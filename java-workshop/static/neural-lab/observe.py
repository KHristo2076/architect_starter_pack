"""Collect the student's model outputs inside the Python runner."""
import base64
import json

import numpy as np

from model import train


def main():
    X = np.array([[0., 0.], [1., 0.], [0., 1.], [1., 1.]])
    y = np.array([[0.], [1.], [1.], [0.]])
    # Pixel centres cover [-0.25, 1.25] on each axis. First row is at the top.
    axis = -0.25 + (np.arange(32) + 0.5) * 1.5 / 32
    xx, yy = np.meshgrid(axis, axis[::-1])
    grid = np.column_stack((xx.ravel(), yy.ravel()))
    frames = []
    last = None
    calls, stride = 0, 1

    def record(epoch, predict, hidden=None):
        nonlocal last, calls, stride
        if not isinstance(epoch, (int, np.integer)) or not 0 <= epoch <= 2**53 - 1:
            raise ValueError("Номер эпохи должен быть целым неотрицательным числом.")
        if last is not None and epoch <= last["epoch"]:
            raise ValueError("Передавай снимки в порядке возрастания эпох.")

        def scores(points):
            values = np.asarray(predict(points.copy()), dtype=float)
            if values.shape not in ((len(points),), (len(points), 1)):
                raise ValueError("predict(points) должен вернуть одно число на строку входа.")
            if not np.isfinite(values).all():
                raise ValueError("Прогноз содержит NaN или бесконечность. Проверь шаг обучения.")
            return values.ravel()

        outputs = scores(X)
        loss = float(np.mean((outputs - y.ravel()) ** 2) / 2)
        if not np.isfinite(loss):
            raise ValueError("Потеря вышла за диапазон чисел. Уменьши шаг обучения.")
        activations = None
        if hidden is not None:
            values = np.asarray(hidden(X.copy()), dtype=float)
            if values.ndim != 2 or values.shape[0] != len(X) or not np.isfinite(values).all():
                raise ValueError("hidden(X) должен вернуть конечные значения формы (4, число узлов).")
            activations = values[:, :6].tolist()

        # Keep the first and last observation even for long custom training loops.
        last = dict(epoch=int(epoch), scores=outputs.tolist(), loss=loss, hidden=activations,
                    mask=base64.b64encode(np.packbits(scores(grid) >= 0.5)).decode("ascii"))
        if calls % stride == 0:
            frames.append(last)
            if len(frames) >= 23:
                frames[:] = frames[::2]
                stride *= 2
        calls += 1

    train(X.copy(), y.copy(), record)
    if last is None:
        raise ValueError("Добавь record(epoch, predict) в функцию train, чтобы снять прогнозы.")
    if frames[-1] is not last:
        frames.append(last)
    # The shared runner caps stdout. For wide hidden layers keep fewer snapshots.
    while True:
        payload = json.dumps(frames, allow_nan=False, separators=(",", ":"))
        if len(payload) <= 12000:
            break
        frames = frames[:-1:2] + frames[-1:]
    print("\nNN_FRAMES=" + payload)


if __name__ == "__main__":
    main()
