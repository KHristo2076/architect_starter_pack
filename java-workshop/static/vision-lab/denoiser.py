import numpy as np


def predict_clean(noisy, alpha, patterns):
    # noisy: кадр 12×12. patterns: варианты чистой фигуры.
    # alpha — накопленная доля сигнала (ᾱ), от 0 до 1.
    errors = (noisy - np.sqrt(alpha) * patterns) ** 2
    scores = -errors.sum(axis=(1, 2)) / (2 * (1 - alpha))

    # Более похожий образец получает больший вес.
    weights = np.exp(scores - scores.max())
    weights /= weights.sum()
    return np.sum(weights[:, None, None] * patterns, axis=0)


def reverse_step(noisy, clean, alpha, next_alpha):
    # Выдели шум и смешай его с чистым кадром в новой пропорции.
    noise = (noisy - np.sqrt(alpha) * clean) / np.sqrt(1 - alpha)
    return np.sqrt(next_alpha) * clean + np.sqrt(1 - next_alpha) * noise
