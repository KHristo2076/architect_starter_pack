# Журнал прогресса и компетенций

## Шкала самостоятельности

- **0 — не начато:** нет результата.
- **1 — по инструкции:** получен результат, но без прогноза и объяснения.
- **2 — самостоятельно:** решение воспроизведено, сбой исправлен, доказательства сохранены.
- **3 — перенос и защита:** решена изменённая задача, названы компромиссы и границы вывода.

Отмечайте дату, уровень и ссылку на доказательство. Повторная отметка возможна только после нового варианта задания, а не повторного чтения.

## Карта компетенций

| Компетенция | Уровень | Доказательство |
|---|---:|---|
| Картирую поток поставки и нахожу очередь | 0 | |
| Объясняю Git graph, index, merge/rebase и безопасный revert | 0 | |
| Диагностирую процессы, systemd, права и ресурсы Linux | 0 | |
| Разделяю DNS, TCP, TLS и HTTP по экспериментам | 0 | |
| Пишу Bash с безопасным quoting, lock, timeout и кодами | 0 | |
| Пишу Python automation с тестами и ограниченными retries | 0 | |
| Проектирую unit/integration/contract/smoke проверки | 0 | |
| Собираю non-root OCI image и управляю cache/context | 0 | |
| Восстанавливаю данные и измеряю RPO/RTO | 0 | |
| Строю CI с минимальными правами и воспроизводимыми artifacts | 0 | |
| Продвигаю один digest и выполняю проверенный rollback | 0 | |
| Работаю с Terraform state, drift, modules и locking | 0 | |
| Пишу идемпотентные Ansible roles с негативными проверками | 0 | |
| Объясняю путь Kubernetes API → etcd → controllers → node | 0 | |
| Диагностирую rollout, Service, storage, probes и resources | 0 | |
| Применяю RBAC, NetworkPolicy и runtime security | 0 | |
| Строю RED/USE metrics, structured logs и связанные traces | 0 | |
| Формулирую SLI/SLO и считаю error budget | 0 | |
| Настраиваю Helm и GitOps с безопасными prune/selfHeal | 0 | |
| Провожу Game Day и пишу проверяемый postmortem | 0 | |

## Трекер лабораторных

| Работа | Тема | Готово | Уровень | Ссылка на доказательство |
|---|---|---|---:|---|
| L01 | Процессы и `/proc` | [ ] | 0 | |
| L02 | systemd | [ ] | 0 | |
| L03 | Filesystem и loopback | [ ] | 0 | |
| L04 | SSH и права | [ ] | 0 | |
| L05 | Backup/restore | [ ] | 0 | |
| L06 | DNS/TCP/HTTP | [ ] | 0 | |
| L07 | Reverse proxy и TLS | [ ] | 0 | |
| L08 | Bash backup | [ ] | 0 | |
| L09 | Python health-checker | [ ] | 0 | |
| L10 | Git history | [ ] | 0 | |
| L11 | Git conflict/recovery | [ ] | 0 | |
| L12 | Тестовая стратегия | [ ] | 0 | |
| L13 | Docker lifecycle | [ ] | 0 | |
| L14 | Dockerfile | [ ] | 0 | |
| L15 | Compose + PostgreSQL | [ ] | 0 | |
| L16 | Image security | [ ] | 0 | |
| L17 | Минимальный CI | [ ] | 0 | |
| L18 | Cache/artifacts | [ ] | 0 | |
| L19 | Promotion/rollback | [ ] | 0 | |
| L20 | DevSecOps | [ ] | 0 | |
| L21 | kind и reconciliation | [ ] | 0 | |
| L22 | Deployment rollout | [ ] | 0 | |
| L23 | Service/endpoints/DNS | [ ] | 0 | |
| L24 | PostgreSQL/PVC/StatefulSet | [ ] | 0 | |
| L25 | Resources/probes/OOM | [ ] | 0 | |
| L26 | RBAC/NetworkPolicy | [ ] | 0 | |
| L27 | Hard Way | [ ] | 0 | |
| L28 | Terraform local | [ ] | 0 | |
| L29 | Terraform modules/environments | [ ] | 0 | |
| L30 | Ansible basics | [ ] | 0 | |
| L31 | Ansible role | [ ] | 0 | |
| L32 | Prometheus/Grafana | [ ] | 0 | |
| L33 | OpenTelemetry | [ ] | 0 | |
| L34 | Helm | [ ] | 0 | |
| L35 | Argo CD | [ ] | 0 | |
| L36 | Game Day | [ ] | 0 | |

## Ворота итогового проекта

- [ ] C1: приложение, тесты, image и Compose.
- [ ] C2: CI, security, immutable artifact и evidence.
- [ ] C3: Kubernetes, storage, rollout, probes и security.
- [ ] C4: metrics/logs/traces, dashboard, alert и SLO.
- [ ] C5: Helm и environments без повторной сборки.
- [ ] C6: production design, backup/restore и RPO/RTO.
- [ ] C7: GitOps, drift, rollback и разделение прав.
- [ ] C8: нагрузка, Game Day и повторное улучшение.
- [ ] C9: чистый deploy и устная защита.

## Итоговая самопроверка

- [ ] Все реальные секреты исключены из истории, images, state и evidence.
- [ ] Каждый зелёный результат имеет команду и проверяемый инвариант.
- [ ] Каждый сбой имеет причину, а не только симптом.
- [ ] Каждая архитектура называет хотя бы один отказ, который она не переживает.
- [ ] Restore и rollback доказаны на практике.
- [ ] Очистка выполнена; облачные расходы остановлены.
