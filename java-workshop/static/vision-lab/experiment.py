"""Детерминированный DDIM с учебной моделью распределения чистых фигур."""
import json
import numpy as np
from denoiser import predict_clean, reverse_step

SIZE = 12
STEPS = 12
CENTERS = [(4, 4), (4, 7), (7, 4), (7, 7)]
SHAPES = ["ring", "cross", "diamond"]


def picture(shape, center, rng):
    y, x = np.indices((SIZE, SIZE))
    dy, dx = abs(y - center[0]), abs(x - center[1])
    if shape == "ring":
        r2 = dx**2 + dy**2
        mask = (4 <= r2) & (r2 <= 10)
    elif shape == "cross":
        mask = ((dx == 0) & (dy <= 3)) | ((dy == 0) & (dx <= 3))
    else:
        mask = dx + dy <= 3
    return np.clip(np.where(mask, .88, -.9) + rng.normal(0, .06, mask.shape), -1, 1)


def fit_patterns(allowed):
    rng = np.random.default_rng(370)
    # Есть метки формы и положения. Среднее — оценка чистого прототипа.
    patterns = [np.mean([picture(s, c, rng) for _ in range(16)], axis=0)
                for s in SHAPES for c in CENTERS]
    return np.array([p for s, p in zip(np.repeat(SHAPES, len(CENTERS)), patterns) if s in allowed])


def frame(x):
    x = np.asarray(x, dtype=float)
    if x.shape != (SIZE, SIZE) or not np.isfinite(x).all():
        raise ValueError("Функция должна вернуть кадр 12×12 с конечными числами.")
    return x


def pack(x):
    return np.rint((np.clip(x, -1, 1) + 1) * 127.5).astype(np.uint8).tobytes().hex()


def run(config):
    seed = config["seed"]
    if type(seed) is not int or not 0 <= seed <= 99999:
        raise ValueError("Seed должен быть целым от 0 до 99999.")
    mode, label = config["mode"], config["shape"]
    if mode not in ("generate", "restore") or label not in ["all", *SHAPES]:
        raise ValueError("Выбери режим и семейство фигур.")
    allowed = SHAPES if label == "all" else [label]
    patterns = fit_patterns(allowed)
    # Отдельный поток для исходника: шум одного seed совпадает между режимами.
    rng = np.random.default_rng(seed)
    target_rng = np.random.default_rng(seed + 100000)
    source = picture(target_rng.choice(allowed), CENTERS[target_rng.integers(len(CENTERS))], target_rng)
    noise = rng.standard_normal(source.shape)
    start = .15 if mode == "restore" else .0001
    alphas = np.cos(np.linspace(np.arccos(np.sqrt(start)), 0, STEPS + 1))**2
    current = (np.sqrt(start)*source + np.sqrt(1-start)*noise) if mode == "restore" else noise
    states, estimates = [pack(current)], []
    for alpha, next_alpha in zip(alphas, alphas[1:]):
        clean = frame(predict_clean(current.copy(), alpha, patterns.copy()))
        current = frame(reverse_step(current.copy(), clean.copy(), alpha, next_alpha))
        estimates.append(pack(clean))
        states.append(pack(current))
    result = dict(states=states, estimates=estimates, alpha=alphas.tolist())
    if mode == "restore":
        result.update(source=pack(source), mse=float(np.mean((current-source)**2)))
    return result


if __name__ == "__main__":
    print("\nVISION_RESULT=" + json.dumps(run(json.loads(input())), allow_nan=False))
