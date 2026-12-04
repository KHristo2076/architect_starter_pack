import numpy as np


def train(X, y, record):
    rate = 0.1
    epochs = 400
    # Два узла получают сумму сигналов, второй включается позже.
    W = np.array([[1., 1.], [1., 1.]])
    b = np.array([0., -1.])
    V = np.array([[0.2], [-0.2]])
    c = np.zeros(1)

    def hidden(points):
        return np.maximum(0, points @ W + b)

    def predict(points):
        return hidden(points) @ V + c

    for epoch in range(epochs + 1):
        if epoch % 20 == 0 or epoch == epochs:
            record(epoch, predict, hidden)
        if epoch == epochs:
            break

        # Прямой проход и градиент средней половины квадрата ошибки.
        h = hidden(X)
        error = (predict(X) - y) / len(X)
        dh = (error @ V.T) * (h > 0)
        # Все градиенты вычислены по прежнему состоянию сети.
        W -= rate * (X.T @ dh)
        b -= rate * dh.sum(axis=0)
        V -= rate * (h.T @ error)
        c -= rate * error.sum(axis=0)
