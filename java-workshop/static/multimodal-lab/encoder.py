import numpy as np


def audio_features(power):
    # power[кадр, частота]: 65 частот от 0 до 4000 Гц.
    # Сохраняем порядок четырёх частей сигнала.
    bands = np.array_split(power[:, 1:], 8, axis=1)
    energy = np.stack([b.sum(axis=1) for b in bands], axis=1)
    parts = np.array_split(energy, 4, axis=0)
    return np.concatenate([np.log1p(p.mean(axis=0)) for p in parts])


def fuse(audio, text, text_weight):
    # Векторы уже спроецированы в пространство пикселей и нормированы.
    # 0 — только звук, 1 — только текст.
    return (1 - text_weight) * audio + text_weight * text
