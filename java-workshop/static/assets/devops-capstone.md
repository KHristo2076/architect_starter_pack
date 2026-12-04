# Итоговый проект: Notes API как production-like платформа

![Архитектура итогового проекта](assets/capstone-architecture.png)

## 1. Задача

Постройте и защитите полный жизненный цикл небольшого сервиса заметок. Проект начинается с приложения в [starter/](starter/), но оценка зависит от ваших самостоятельных изменений и доказательств, а не от копирования стартовых файлов. Допускается другое приложение с эквивалентными границами: HTTP API, stateful-зависимость, конфигурация, миграции, метрики и пользовательские сценарии.

**Главный инвариант:** одно reviewed изменение проходит автоматические проверки, создаёт неизменяемый артефакт, продвигается в staging и production-like среду без повторной сборки, наблюдается через SLI, безопасно возвращается на предыдущую версию и восстанавливает данные после оговорённого сбоя.

Основной маршрут выполняется локально через Docker, kind и бесплатные open-source компоненты. Облачный managed Kubernetes может заменить kind, но не добавляет баллов сам по себе. При облачном варианте обязательны смета, минимальные IAM, budget alerts и доказанный teardown.

## 2. Функциональные требования

| Endpoint/сценарий | Контракт |
|---|---|
| `GET /` | Возвращает имя сервиса, версию и commit; не раскрывает environment secrets. |
| `POST /notes` | Принимает JSON `{ "text": "..." }`, валидирует 1–500 символов, возвращает `201` и стабильный ID. |
| `GET /notes` | Возвращает список с детерминированным порядком и понятной пагинацией в расширенной версии. |
| `GET /notes/<id>` | Возвращает note или корректный `404` без внутренней ошибки SQL. |
| `GET /health/live` | Показывает способность процесса обслуживать проверку; не зависит от каждой внешней системы. |
| `GET /health/ready` | Проверяет готовность получать трафик, включая критическую БД по выбранной политике. |
| `GET /metrics` | Экспортирует ограниченные по кардинальности HTTP/application metrics. |
| Повторный запуск | App recreate не удаляет сохранённые заметки; миграции повторяются безопасно. |
| Неверный ввод | Возвращает понятный 4xx, не создаёт частичную запись и не печатает stack trace пользователю. |

Расширения — update/delete, идемпотентное создание, authentication или pagination — выполняются после базового сквозного потока. Они не компенсируют отсутствие restore, security или observability.

## 3. Нефункциональные требования

| Область | Обязательный результат |
|---|---|
| Воспроизводимость | Чистый стенд поднимается по README одним документированным сценарием; версии инструментов и зависимости зафиксированы. |
| Поставка | Короткие ветки, review, автоматические тесты, защита основной ветки и осмысленная история. |
| Артефакт | Один OCI image с immutable tag/digest, SBOM и provenance; production использует тот же digest, что staging. |
| Конфигурация | Нет секретов в Git/image/логах; dev/staging/production различаются values, а не пересборкой. |
| Kubernetes | Namespace, Deployment, Service, PostgreSQL StatefulSet/PVC, probes, requests/limits, securityContext и ограниченный ServiceAccount. |
| Сеть | Только необходимые published ports; NetworkPolicy с реальным enforcement или документированный отдельный совместимый стенд. |
| Наблюдаемость | RED-метрики, structured logs, trace критического пути, dashboard, alert и ссылка на runbook. |
| Надёжность | Один SLI доступности и один latency SLI, SLO, error budget и критерий остановки rollout. |
| Безопасность | Least privilege CI/CD/Kubernetes, dependency/secret/image scanning, политика исключений и runtime hardening. |
| Восстановление | Logical backup PostgreSQL, restore в отдельную среду, измеренные RPO/RTO и проверка пользовательского запроса. |
| Управление изменениями | Rolling update, неуспешный canary/учебный release, возврат и совместимая миграция expand/contract. |
| Очистка | Повторяемый teardown; в облаке проверены LB, volumes, IP, snapshots, DNS и остаточные расходы. |

Цель доступности **99,9%** используется как учебный SLO для заданного контролируемого окна, а не как заявление о реальной годовой надёжности. Latency target выбирается после baseline и нагрузочного профиля. Нельзя сравнивать чужой ноутбук с фиксированным числом миллисекунд: оцениваются методика, воспроизводимость, ошибки измерения и вывод в пределах стенда.

## 4. Обязательная структура репозитория

Допустимы эквивалентные layouts, если владение и поток очевидны.

```text
notes-platform/
├── app/
│   ├── app.py
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── tests/
├── deploy/
│   ├── docker/
│   │   ├── Dockerfile
│   │   └── compose.yaml
│   ├── helm/notes-api/
│   │   ├── Chart.yaml
│   │   ├── values.yaml
│   │   ├── values.schema.json
│   │   ├── values-dev.yaml
│   │   ├── values-staging.yaml
│   │   └── templates/
│   ├── terraform/
│   │   ├── modules/
│   │   └── environments/
│   └── ansible/
├── config/                      # либо отдельный защищённый GitOps repo
│   ├── applications/
│   └── environments/
├── observability/
│   ├── prometheus/
│   ├── grafana/
│   ├── otel/
│   └── alerts/
├── scripts/
├── docs/
│   ├── architecture.md
│   ├── threat-model.md
│   ├── slo.md
│   ├── runbook.md
│   ├── adr/
│   ├── game-day.md
│   └── postmortem.md
├── evidence/
│   ├── releases/
│   ├── load-tests/
│   └── restore/
├── .github/workflows/           # или .gitlab-ci.yml
└── README.md
```

`evidence/` содержит только безопасные отчёты, JSON, sanitized logs и ссылки. Terraform state, kubeconfig, private keys, `.env`, реальные облачные credentials и несанированные дампы БД в Git не попадают.

## 5. Этапы выполнения

### C1. Приложение и контейнер — дни 26–37

Форкните или скопируйте starter в собственный репозиторий, добавьте контрактные проверки и воспроизводимый Dockerfile. Запустите Notes API и PostgreSQL через Compose, создайте заметку, пересоздайте оба контейнера и докажите сохранность. Сравните development и runtime зависимости, настройте non-root пользователя и graceful stop.

**Приёмка:** unit-тесты и integration test проходят; image digest записан; read-only путь вызывает ожидаемый контролируемый отказ; `docker compose config` не содержит случайных секретов; данные сохраняются после recreate.

### C2. CI и безопасная поставка — дни 38–49

Создайте pipeline на GitHub Actions или GitLab CI: validate → unit/integration tests → build → security → publish → staging smoke. Каждая работа имеет минимальные права и timeout. Cache может исчезнуть без потери корректности; артефакт имеет checksum и связь с source commit. Security exception, если потребуется, содержит владельца и срок.

**Приёмка:** failing test блокирует publish; непроверенный PR не получает production secrets; release evidence включает digest, SBOM, provenance и test report; повторный запуск не перезаписывает уже выпущенный immutable artifact.

### C3. Kubernetes — дни 50–60

Разверните Notes API с двумя replicas там, где это не мешает учебному профилю, и PostgreSQL со стабильным хранилищем. Настройте Service, readiness/liveness/startup, requests/limits, non-root и запрет privilege escalation. ServiceAccount приложения не получает токен без необходимости. Реализуйте неуспешную readiness и возврат предыдущего digest.

**Приёмка:** удаление app Pod не теряет данные; БД recreate сохраняет PVC; остановка БД убирает готовность без restart-шторма; неправильный selector диагностирован; запрещённый RBAC/API запрос отклонён.

### C4. Observability и SLO — дни 73–77

Инструментируйте HTTP-путь и DB-вызов. Создайте RED-dashboard, журнал с trace ID и trace от HTTP до PostgreSQL там, где instrumentation это поддерживает. Напишите SLI implementation с numerator/denominator, исключениями и источником измерения. Настройте alert по устойчивому пользовательскому симптому и привяжите runbook.

**Приёмка:** контролируемый 5xx расходует error budget и вызывает ожидаемый сигнал; короткий шумовой всплеск не создаёт ложный page; labels не содержат user ID/raw URL; отчёт указывает окно, sampling и периоды отсутствия данных.

### C5. Helm и environments — дни 78–80

Упакуйте приложение в chart с JSON Schema для values. Dev, staging и production-like используют один chart и один digest на этапе promotion; различаются только объявленные параметры. Сохраните `helm template` output в CI и проверьте immutable selectors и недопустимые пустые значения.

**Приёмка:** lint/template проходят для всех сред; upgrade и rollback выполнены; секреты не находятся в values; chart version и app version имеют понятную независимую семантику.

### C6. Production design и восстановление — дни 81–83

Напишите threat model и архитектурную схему отказов. Выполните PostgreSQL backup, удалите тестовую запись и восстановите её в отдельную БД/среду. Измерьте полный RTO и фактический RPO. При облачном варианте опишите AZ, IAM, secrets, network и стоимость; при локальном — какие облачные отказы не моделируются.

**Приёмка:** restore проверен приложением, а не только наличием `.sql`; backup не доступен публично; teardown не удаляет последнюю проверенную копию до завершения приёмки; границы локального HA вывода явно названы.

### C7. GitOps — дни 84–86

Настройте Argo CD или эквивалентный reconciler. CI обновляет config repo через reviewed и защищённый процесс; CD-agent имеет доступ только к нужным namespace/resources. Проверьте drift, selfHeal, несинхронизируемый image, безопасный prune и Git revert. Отдельно объясните, почему возврат конфигурации не отменяет уже применённую миграцию.

**Приёмка:** live drift обнаружен и исправлен; failed release не становится Healthy; production identity CI не имеет cluster-admin; source commit, config commit и digest связаны в release record.

### C8. Нагрузка и Game Day — дни 87–89

Создайте воспроизводимый профиль k6 или другого инструмента: смесь чтения/записи, stages, duration, thresholds и ограничение интенсивности. Проведите baseline, затем один controlled failure по L36. Сохраните сырой результат без секретов, версии стенда, resource limits и анализ p95/error ratio/saturation.

**Приёмка:** есть baseline и повтор после изменения; тест не создаёт неограниченную нагрузку; восстановление измерено; postmortem содержит проверяемые действия; хотя бы одно действие повторно доказало эффект.

### C9. Защита — день 90

За 20–30 минут покажите путь одного изменения, pipeline, фактический digest, rollout, dashboard, пользовательский SLI, сбой и возврат. Затем выполните restore или предъявите свежий воспроизводимый протокол с повтором ключевой проверки. Завершите ответом на изменённое условие и обзором сознательных ограничений.

**Приёмка:** защита идёт на живом или заново созданном стенде; ученик не читает заранее готовый рассказ без демонстрации; каждый вывод подкреплён артефактом или наблюдением.

## 6. Минимальный набор ADR

| ADR | Обязательные альтернативы |
|---|---|
| Ветвление и включение функций | Trunk-based + short branches против долгоживущих release branches; feature flag против отдельного deploy. |
| CI/CD platform | GitHub Actions против GitLab CI; hosted против self-hosted runner. |
| Artifact identity | Mutable tag против immutable tag + digest; registry retention. |
| State и среды Terraform | Workspaces против отдельных root modules/backends; монолитный state против разделения. |
| PostgreSQL в Kubernetes | StatefulSet в учебном кластере против managed database; local PV против внешнего хранилища. |
| Конфигурация Kubernetes | Helm против Kustomize; один repo против отдельного config repo. |
| Наблюдаемость | Pull metrics против push для конкретных задач; sampling traces; retention logs. |
| GitOps safety | Auto/manual sync, prune, selfHeal, AllowEmpty и blast radius. |
| Backup/DR | Logical dump, snapshot и replica: какие отказы каждый метод закрывает. |

Каждый ADR содержит контекст, требования, минимум две альтернативы, решение, последствия, доказательство и условие пересмотра. Выбор «самого популярного» инструмента без требований не засчитывается.

## 7. Рубрика — 100 баллов

| Область | Баллы | Полный балл означает |
|---|---:|---|
| Архитектура и контракт приложения | 10 | Пользовательские пути, данные, миграции и failure boundaries понятны и проверены. |
| Git, review и документация решений | 5 | История мала и прослеживаема; ADR сравнивают альтернативы; нет секретов. |
| Контейнеры | 10 | Non-root, signals, health, volume, повторяемый multi-stage build и digest. |
| CI и артефакты | 15 | Тесты реально блокируют, cache не влияет на корректность, один артефакт продвигается, evidence полон. |
| IaC и конфигурация | 10 | Повторяемость, modules, state/drift policy, Ansible idempotency и безопасные environments. |
| Kubernetes | 15 | Работают rollout/storage/network/probes/resources/security; сбой диагностирован по объектам и событиям. |
| Observability и SRE | 10 | Связанные signals, корректные PromQL/SLI/SLO, полезный alert и runbook. |
| Security и supply chain | 10 | Least privilege, OIDC/защищённые credentials, SBOM/provenance, scanning и runtime controls. |
| GitOps и выпуск | 5 | Drift/reconcile/rollback доказаны; права разделены; риск prune/selfHeal управляется. |
| Backup, Game Day и постmortem | 5 | Restore, RPO/RTO и улучшение после повторного эксперимента проверены. |
| Защита и перенос решения | 5 | Ученик отвечает на новые ограничения и называет границы своих выводов. |

**Оценка:** 90–100 — сильная инженерная защита; 75–89 — зачёт с отдельными зонами развития; 60–74 — доработка обязательных пробелов; менее 60 — проект не готов. Критические блокеры ниже имеют приоритет над суммой.

## 8. Критические блокеры

- Настоящий секрет, private key, production kubeconfig или дамп чувствительных данных опубликован в репозитории/artifacts.
- Невозможно повторить развёртывание на чистом стенде по README.
- Failing tests или security gate можно обойти обычным следующим успешным `echo`/маскировкой статуса.
- Production собирает отдельный образ вместо продвижения проверенного digest без отдельного обоснования и доказательства эквивалентности.
- CI или app identity имеет неограниченный cluster-admin без крайней необходимости, а такая необходимость в учебном проекте практически отсутствует.
- Backup существует, но restore и пользовательская проверка не выполнены.
- Liveness проверяет внешнюю БД и создаёт restart-шторм, а сбой не устранён.
- Наблюдаемость содержит секреты/PII в labels, baggage или журналах.
- Выпуск или rollback считается успешным без readiness и пользовательского smoke test.
- Game Day выполнен на чужом/production ресурсе либо без stop conditions.

## 9. Вопросы с изменённым условием

На защите выбираются минимум два вопроса. Ответ должен изменить конкретное решение или доказательство, а не быть общим рассуждением.

1. Нагрузка выросла в 10 раз, а latency SLO остался прежним. Что измерите до изменения replicas и limits?
2. PostgreSQL недоступна 90 секунд. Как ведут себя readiness, liveness, HPA, очередь запросов и error budget?
3. Секрет БД нужно перевыпустить без простоя. Какие компоненты и порядок rotation потребуются?
4. Один узел удалён во время rolling update. Как requests, PDB, capacity и readiness влияют на результат?
5. Config repo скомпрометирован. Какие права и проверки ограничивают ущерб, как отозвать доверие и восстановить состояние?
6. Нужно сократить расходы observability вдвое. Какие labels, retention и sampling измените и какую диагностическую способность потеряете?
7. Разработчиков стало восемь команд. Как изменятся владение платформой, config repos, review и шаблоны сервисов?
8. Миграция должна удалить колонку. Как разложить выпуски, чтобы старая версия оставалась работоспособной?
9. Registry недоступен во время восстановления. Какие копии образов и политика кеширования нужны?
10. AI предлагает удалить «зависший» Pod и разблокировать Terraform state. Какие наблюдения и подтверждения обязательны до действия?

## 10. Финальный пакет доказательств

- Ссылка на защищённую историю изменений и минимум три содержательных ADR.
- Успешный pipeline и отдельный failing pipeline, доказывающий блокировку.
- Release manifest с source/config commit, digest, SBOM, provenance и approval.
- Rendered Helm values для сред без секретов и успешный smoke test.
- Скриншот/экспорт dashboard плюс воспроизводимые PromQL/Log/Trace запросы.
- SLO и error-budget расчёт за названное окно.
- Threat model с негативными тестами IAM/RBAC/network.
- Нагрузочный отчёт с профилем, стендом, baseline, результатом и ограничением вывода.
- Backup/restore протокол с фактическими RPO/RTO.
- Game Day timeline, rollback и postmortem с повторно проверенным улучшением.
- Teardown checklist и подтверждение отсутствия облачных остатков, если облако использовалось.
- Личная ретроспектива: три решения, которые ученик теперь умеет обосновать, и два ограничения проекта, требующие следующего эксперимента.
