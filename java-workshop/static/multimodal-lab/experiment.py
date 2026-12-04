"""Поиск пиктограммы по парным примерам текста, сигнала и изображения."""
import base64
import json
import re
import numpy as np
from encoder import audio_features, fuse

RATE = 8000
N = 4096
NAMES = ["Готово", "Ожидание", "Ошибка"]
PHRASES = [
    ["заказ готов", "работа завершена", "всё готово"],
    ["идёт ожидание", "ждём ответ", "подожди немного"],
    ["произошла ошибка", "работа прервана", "сбой системы"],
]
LEXICON = sorted({token for group in PHRASES for phrase in group for token in phrase.split()})


def caption(text):
    words = re.findall(r"[а-яё]+", text.lower())
    return np.asarray([words.count(w) for w in LEXICON], dtype=float)


def badge(kind, rng, vary=True):
    y, x = np.indices((12, 12))
    if vary:
        dy, dx = rng.choice([-1, 0, 1], size=2, p=[.15, .7, .15])
        y, x = y + dy, x + dx
    if kind == 0:
        lit = ((x >= 2) & (x <= 5) & (y == x+3)) | ((x >= 5) & (x <= 10) & (y == 13-x))
    elif kind == 1:
        lit = ((x == 4) | (x == 7)) & (y >= 2) & (y <= 9)
    else:
        lit = ((x == y) | (x == 11-y)) & (y >= 2) & (y <= 9)
    return lit.astype(float)


def sound(kind, rng, noise):
    tones = [(420, 1080), (620, 620), (1080, 420)][kind]
    freq_scale = rng.uniform(.95, 1.05)
    gap = rng.uniform(.005, .025)
    t = np.arange(N) / RATE
    samples = np.zeros(N)
    for onset, freq in zip((.025, .265+gap), tones):
        phase = np.clip((t-onset)/.18, 0, 1)
        envelope = np.sin(np.pi*phase)**2
        samples += .68*envelope*np.sin(2*np.pi*freq*freq_scale*t)
    return np.clip(samples + noise*rng.normal(0, .38, N), -1, 1)


def spectrogram(wave):
    frames = np.lib.stride_tricks.sliding_window_view(wave, 128)[::80]
    return abs(np.fft.rfft(frames*np.hanning(128), axis=1))**2


def normalize(x):
    length = np.linalg.norm(x)
    return x/length if length > 1e-10 else np.zeros_like(x)


def checked_vector(value, length=None):
    v = np.asarray(value, dtype=float)
    if v.ndim != 1 or not 1 <= v.size <= 256 or (length is not None and len(v) != length) or not np.isfinite(v).all():
        raise ValueError("Ожидается конечный одномерный вектор фиксированной длины (1…256).")
    return v


def project(train, images, query):
    # Минимизируем ||X W - Y||² + λ ||W||². Нулевой вход даёт нулевой выход.
    X = np.stack(train)
    W = np.linalg.solve(X.T @ X + 15*np.eye(X.shape[1]), X.T @ images)
    return normalize(query @ W)


def run(config):
    kind, seed, noise, weight = (config[k] for k in ("kind","seed","noise","weight"))
    if kind not in (0,1,2) or type(seed) is not int or not 0 <= seed <= 9999:
        raise ValueError("Выбери сигнал и целый seed от 0 до 9999.")
    if not (0 <= noise <= 1 and 0 <= weight <= 1):
        raise ValueError("Шум и доля текста должны быть между 0 и 1.")
    rng = np.random.default_rng(2026)
    audio_train, text_train, images = [], [], []
    for cls in range(3):
        for i in range(30):
            wave = sound(cls, rng, rng.uniform(0,.23))
            audio_train.append(checked_vector(audio_features(spectrogram(wave))))
            text_train.append(caption(PHRASES[cls][i%3]))
            images.append(badge(cls,rng).ravel())
    target = np.stack(images)
    # Убираем общие для изображений фон и штрихи.
    center = target.mean(axis=0)
    target -= center
    signal = sound(kind, np.random.default_rng(seed), noise)
    pcm = np.rint((signal+1)*127.5).astype(np.uint8)
    power = spectrogram((pcm.astype(float)-128)/128)
    a = project(audio_train, target, checked_vector(audio_features(power), len(audio_train[0])))
    words = caption(config["text"])
    t = project(text_train, target, words)
    combined = normalize(checked_vector(fuse(a.copy(), t.copy(), weight), 144))
    gallery = [badge(c,rng,False) for c in range(3)]
    vectors = np.stack([normalize(im.ravel()-center) for im in gallery])
    db = 10*np.log10(np.maximum(power, 1e-10))
    # Для всех запусков используется один цветовой диапазон -35…30 дБ.
    levels = np.rint(np.clip((db+35)/65,0,1)*255).astype(np.uint8)
    pack = lambda buf: base64.b64encode(buf.tobytes()).decode("ascii")
    return dict(pcm=pack(pcm), spec=pack(levels), frames=len(power), rate=RATE,
                icons=[pack(im.astype(np.uint8)) for im in gallery],
                audio=(vectors @ a).tolist(), text=(vectors @ t).tolist(),
                scores=(vectors @ combined).tolist(), words=int(words.sum()),
                active=bool(np.linalg.norm(combined) > 0), names=NAMES)


if __name__ == "__main__":
    print("\nMM_RESULT=" + json.dumps(run(json.loads(input())), ensure_ascii=False, allow_nan=False))
