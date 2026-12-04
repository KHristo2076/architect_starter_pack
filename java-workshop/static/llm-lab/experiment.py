"""Учебный decoder-only Transformer. Запуск из той же папки, что и recipe.py."""
import json
import numpy as np
import recipe

VOCAB = "узнай проверь сверь заказ рейс ответ принят собран вылетел".split()
IDS = {word: i for i, word in enumerate(VOCAB)}
INTENTS = {"заказ": "собран", "рейс": "вылетел"}
PROMPTS = [[verb, noun, "ответ"] for verb in ("узнай", "проверь", "сверь") for noun in INTENTS]


def encode(rows):
    return np.array([[IDS[word] for word in row] for row in rows])


def softmax(x):
    exp = np.exp(x - x.max(axis=-1, keepdims=True))
    return exp / exp.sum(axis=-1, keepdims=True)


class Decoder:
    def __init__(self, width=12):
        rng = np.random.default_rng(7)
        shapes = {"embed": (len(VOCAB), width), "pos": (3, width),
                  "q": (width, width), "k": (width, width), "v": (width, width),
                  "ff1": (width, 2*width), "ff2": (2*width, width),
                  "head": (width, len(VOCAB))}
        self.w = {key: rng.normal(0, 0.16, shape) for key, shape in shapes.items()}
        self.reset_optimizer()

    def reset_optimizer(self):
        self.step = 0
        self.m = {k: np.zeros_like(w) for k, w in self.w.items()}
        self.v = {k: np.zeros_like(w) for k, w in self.w.items()}

    def forward(self, ids):
        w = self.w
        x = w["embed"][ids] + w["pos"][:ids.shape[1]]
        q, k, v = (x @ w[name] for name in ("q", "k", "v"))
        scores = q @ k.swapaxes(1, 2) / np.sqrt(x.shape[-1])
        future = np.triu(np.ones(scores.shape[1:], dtype=bool), k=1)
        a = softmax(np.where(future, -np.inf, scores))
        h = x + a @ v
        ff = np.tanh(h @ w["ff1"])
        final = h + ff @ w["ff2"]
        return final @ w["head"], (ids, x, q, k, v, a, h, ff, final)

    def update(self, dz, cache, lr):
        ids, x, q, k, v, a, h, ff, final = cache
        w = self.w

        def contract(left, right):
            return left.reshape(-1, left.shape[-1]).T @ right.reshape(-1, right.shape[-1])

        grads = {"head": contract(final, dz)}
        dfinal = dz @ w["head"].T
        grads["ff2"] = contract(ff, dfinal)
        dff = (dfinal @ w["ff2"].T) * (1 - ff**2)
        grads["ff1"] = contract(h, dff)
        dh = dfinal + dff @ w["ff1"].T
        da = dh @ v.swapaxes(1, 2)
        ds = a * (da - (da * a).sum(axis=-1, keepdims=True)) / np.sqrt(x.shape[-1])
        dx = dh.copy()
        for key, grad in (("q", ds @ k), ("k", ds.swapaxes(1, 2) @ q), ("v", a.swapaxes(1, 2) @ dh)):
            grads[key] = contract(x, grad)
            dx += grad @ w[key].T
        grads["pos"] = dx.sum(axis=0)
        grads["embed"] = np.zeros_like(w["embed"])
        np.add.at(grads["embed"], ids, dx)
        self.step += 1
        for key, grad in grads.items():
            self.m[key] = 0.9*self.m[key] + 0.1*grad
            self.v[key] = 0.999*self.v[key] + 0.001*grad**2
            mean = self.m[key] / (1 - 0.9**self.step)
            var = self.v[key] / (1 - 0.999**self.step)
            w[key] -= lr * mean / (np.sqrt(var) + 1e-8)


def language_step(model, rows, mask, lr):
    logits, cache = model.forward(rows[:, :-1])
    targets = rows[:, 1:]
    probs = softmax(logits)
    b, t = np.indices(targets.shape)
    grad = probs.copy()
    grad[b, t, targets] -= 1
    model.update(grad * (mask / mask.sum())[:, :, None], cache, lr)


def train():
    stages = [recipe.PRETRAIN_STEPS, recipe.SFT_STEPS, recipe.DPO_STEPS]
    if not all(type(n) is int and 0 <= n <= 120 for n in stages):
        raise ValueError("Для каждого этапа задай от 0 до 120 целых шагов.")
    beta = float(recipe.BETA)
    if not np.isfinite(beta) or not 0 <= beta <= 5:
        raise ValueError("Выбери BETA от 0 до 5.")
    model = Decoder()
    inputs = encode(PROMPTS)
    snapshots = []

    def snapshot():
        logits, _ = model.forward(inputs)
        snapshots.append(softmax(logits[:, -1]).round(8).tolist())

    snapshot()
    # Общие журналы чаще заканчиваются словом «принят».
    pre = encode([p + [end] for p in PROMPTS for end in ["принят"]*5 + [INTENTS[p[1]]]])
    for _ in range(stages[0]):
        language_step(model, pre, np.ones_like(pre[:, 1:]), 0.012)
    snapshot()
    # У глагола «сверь» нет демонстраций и пар предпочтений.
    demos = encode([p + [end] for p in PROMPTS[:4] for end in [INTENTS[p[1]]]*2 + ["принят"]])
    mask = np.asarray(recipe.sft_mask(demos[:, 1:]), dtype=float)
    if mask.shape != demos[:, 1:].shape or not np.isfinite(mask).all() or mask.min() < 0 or mask.sum() <= 0:
        raise ValueError("Маске нужны форма targets и хотя бы один положительный вес. Все веса конечны и неотрицательны.")
    model.reset_optimizer()
    for _ in range(stages[1]):
        language_step(model, demos, mask, 0.006)
    snapshot()
    ids = np.arange(4)
    chosen = np.array([IDS[INTENTS[p[1]]] for p in PROMPTS[:4]])
    rejected = IDS["принят"]
    ref, _ = model.forward(inputs[:4])
    ref_gap = ref[ids, -1, chosen] - ref[ids, -1, rejected]
    model.reset_optimizer()
    for _ in range(stages[2]):
        logits, cache = model.forward(inputs[:4])
        gap = logits[ids, -1, chosen] - logits[ids, -1, rejected] - ref_gap
        slope = np.asarray(recipe.preference_gradient(gap, beta), dtype=float)
        if slope.shape != gap.shape or not np.isfinite(slope).all():
            raise ValueError("Верни по одной конечной производной для каждой пары.")
        dz = np.zeros_like(logits)
        dz[ids, -1, chosen] = slope / len(ids)
        dz[ids, -1, rejected] = -slope / len(ids)
        model.update(dz, cache, 0.002)
    snapshot()
    return {"vocab": VOCAB, "prompts": [" ".join(p) for p in PROMPTS],
            "chosen": [IDS[INTENTS[p[1]]] for p in PROMPTS], "rejected": rejected,
            "stages": snapshots}


if __name__ == "__main__":
    print("\nLLM_RESULT=" + json.dumps(train(), ensure_ascii=False, allow_nan=False))
