import numpy as np

# Шаги каждого этапа. Поставь SFT_STEPS или DPO_STEPS = 0
# и сравни соседние столбцы. При запуске веса создаются заново.
PRETRAIN_STEPS = 55
SFT_STEPS = 24
DPO_STEPS = 12
BETA = 0.4

def sft_mask(targets):
    # Каждая строка содержит цели [предмет, "ответ", реплика].
    # Единица включает позицию в среднюю потерю.
    mask = np.zeros_like(targets, dtype=float)
    mask[:, -1] = 1
    return mask

def preference_gradient(gap, beta):
    # gap — изменение логарифма шансов пары относительно SFT.
    # Производная -log sigmoid(beta * gap) по gap.
    return -beta * np.exp(-np.logaddexp(0, beta * gap))
