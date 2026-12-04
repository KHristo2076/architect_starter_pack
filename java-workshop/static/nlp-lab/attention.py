import numpy as np


def encode(x, causal):
    # Веса заданы вручную. Попробуй заменить 3.0 на 0.0.
    # Признаки: отличие животных, тип слова, действие, признак глагола.
    q = x[:, [3, 2]] * np.array([3.0, 0.5])
    k = x[:, [1, 2]]
    v = x

    scores = (q @ k.T) / np.sqrt(k.shape[1])
    if causal:
        future = np.triu_indices(len(x), k=1)
        scores[future] = -np.inf

    # Отдельное распределение для каждой позиции запроса.
    weights = np.exp(scores - scores.max(axis=1, keepdims=True))
    weights /= weights.sum(axis=1, keepdims=True)

    context = weights @ v
    return x + context, weights
