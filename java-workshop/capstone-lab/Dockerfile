FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN mkdir /data && chown 10001:10001 /data
COPY *.py ./
COPY ui ./ui
USER 10001:10001
CMD ["python","server.py"]
