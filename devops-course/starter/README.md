# Notes API — стартовый проект

Учебный сервис на Flask с PostgreSQL, Prometheus-метриками и двумя разными health-сигналами. Все credentials в Compose предназначены только для локального стенда. Для capstone закрепите базовые образы по digest, добавьте lockfile/хеши зависимостей и вынесите секреты в выбранный защищённый store.

## Unit-тесты

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
pytest -q
```

Unit-тесты не требуют PostgreSQL и внешнюю сеть после установки зависимостей.

## Compose

```bash
docker compose up -d --build --wait
curl --fail http://127.0.0.1:8080/health/ready
curl --fail -X POST http://127.0.0.1:8080/notes -H 'Content-Type: application/json' -d '{"text":"Первая заметка"}'
curl --fail http://127.0.0.1:8080/notes
```

Остановка с сохранением данных: `docker compose down`. Полное удаление учебного тома выполняется через `docker compose down -v` только после проверки, что данные больше не нужны или имеется проверенная копия.

## kind и Kubernetes

```bash
docker build -t notes-api:local .
kind create cluster --name notes-course
kind load docker-image notes-api:local --name notes-course
kubectl create namespace notes
kubectl create secret generic notes-db -n notes --from-literal=password='training-only' --from-literal=url='postgresql://notes:training-only@notes-db:5432/notes'
kubectl apply -f k8s/
kubectl rollout status statefulset/notes-db -n notes
kubectl rollout status deployment/notes-api -n notes
kubectl port-forward -n notes service/notes-api 8080:80
```

Стартовые манифесты не включают NetworkPolicy, внешний secrets provider, HA PostgreSQL или backup. Это сознательные задания курса, а не production-ready утверждение. Удаление: `kind delete cluster --name notes-course`.
