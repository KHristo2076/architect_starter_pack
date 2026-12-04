import numpy as np


def train(X, y, record):
    rate = 0.1
    epochs = 400
    w = np.array([[0.8], [-0.3]])
    b = np.zeros(1)

    def predict(points):
        return points @ w + b

    for epoch in range(epochs + 1):
        if epoch % 20 == 0 or epoch == epochs:
            record(epoch, predict)
        if epoch == epochs:
            break
        error = (predict(X) - y) / len(X)
        w -= rate * (X.T @ error)
        b -= rate * error.sum(axis=0)
