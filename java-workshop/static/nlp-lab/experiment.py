"""Run the editable attention function and fit a small vocabulary readout."""
import json
import re
import numpy as np
from attention import encode


VOCAB = ["<unk>", "кот", "пёс", "ест", "пьёт", "рыбу", "корм", "молоко", "воду", "<конец>"]
EMBEDDINGS = np.array([
    [0, 0, 0, 0], [1, 1, 0, 0], [-1, 1, 0, 0],
    [0, 0, 1, 1], [0, 0, -1, 1],
    [1, -1, 1, 0], [-1, -1, 1, 0], [1, -1, -1, 0], [-1, -1, -1, 0],
    [0, -1, 0, 0],
], dtype=float)
IDS = {token: i for i, token in enumerate(VOCAB)}
CORPUS = ["кот ест рыбу", "пёс ест корм", "кот пьёт молоко", "пёс пьёт воду"]


def states(ids, causal):
    positions = np.arange(len(ids))[:, None]
    angles = positions / np.array([1.0, 100.0])
    pos = np.stack((np.sin(angles), np.cos(angles)), axis=-1).reshape(len(ids), 4)
    h, weights = encode(EMBEDDINGS[ids] + 0.08 * pos, causal)
    h, weights = np.asarray(h, dtype=float), np.asarray(weights, dtype=float)
    if h.ndim != 2 or h.shape[0] != len(ids) or not h.shape[1]:
        raise ValueError("encode должен вернуть по вектору состояния на каждый токен.")
    if weights.shape != (len(ids), len(ids)):
        raise ValueError("Матрица внимания должна иметь форму T × T.")
    if not np.isfinite(h).all() or not np.isfinite(weights).all():
        raise ValueError("Получены NaN или бесконечность. Проверь softmax и маску.")
    if (weights < 0).any() or not np.allclose(weights.sum(axis=1), 1):
        raise ValueError("Веса должны быть неотрицательны и в каждой строке давать сумму 1.")
    return np.column_stack((h, np.ones(len(ids)))), weights


def fit_head():
    examples, targets = [], []
    for phrase in CORPUS:
        ids = [IDS[token] for token in phrase.split()]
        for t, target in enumerate(ids[1:] + [IDS["<конец>"]]):
            h, _ = states(ids[:t + 1], causal=True)
            examples.append(h[-1])
            targets.append(target)
    features = np.array(examples)
    head = np.zeros((features.shape[1], len(VOCAB)))
    for _ in range(250):
        logits = features @ head
        prob = np.exp(logits - logits.max(axis=1, keepdims=True))
        prob /= prob.sum(axis=1, keepdims=True)
        prob[np.arange(len(targets)), targets] -= 1
        head -= 0.5 * features.T @ prob / len(targets)
    return head


def main():
    tokens = re.findall(r"\w+|[^\w\s]", input().lower())
    if not 1 <= len(tokens) <= 12:
        raise ValueError("Введи от 1 до 12 токенов. Пунктуация тоже занимает место.")
    ids = [IDS.get(token, 0) for token in tokens]
    head = fit_head()
    result = dict(tokens=tokens, ids=ids, vocab=VOCAB)
    for name, causal in [("causal", True), ("full", False)]:
        h, weights = states(ids, causal)
        logits = h @ head
        if not np.isfinite(logits).all():
            raise ValueError("Прогноз вышел за диапазон чисел. Проверь масштаб состояний.")
        result[name] = dict(weights=weights.tolist(), logits=logits.tolist())
    print("\nATTENTION_RESULT=" + json.dumps(result, ensure_ascii=False, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    main()
