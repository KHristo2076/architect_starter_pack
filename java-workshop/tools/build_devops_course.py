#!/usr/bin/env python3
"""Build the original Russian DevOps course JSON from structured daily content."""
from pathlib import Path
import json
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from devops_days import DAYS  # noqa: E402

BLOCKS = [
    ("devops-linux-start", "DevOps и процессы Linux", "Поток поставки, процессы, CLI и systemd: сначала понять систему, затем автоматизировать её.", "Фундамент"),
    ("devops-linux-access", "Файлы, права и SSH", "Файловая система, хранение, владельцы и безопасный удалённый доступ с минимальными правами.", "Фундамент"),
    ("devops-ops-network", "Эксплуатация, хранение и сети", "Планирование работ, restore, TCP/IP, DNS и диагностика отказов по уровням.", "Фундамент"),
    ("devops-automation", "HTTP, Bash и Python", "Reverse proxy, TLS и проверяемая автоматизация с ограничениями, тестами и понятными ошибками.", "Фундамент"),
    ("devops-git", "Git и совместная разработка", "Осмысленная история, ревью, конфликты и безопасное восстановление опубликованных изменений.", "Поставка кода"),
    ("devops-test-container", "Тестирование и первые контейнеры", "Тестовая пирамида, ADR, OCI и жизненный цикл процесса в контейнере.", "Поставка кода"),
    ("devops-docker", "Dockerfile, Compose и образы", "Повторяемая сборка, состояние, сети, multi-stage и сравнение образов по реальным свойствам.", "Поставка кода"),
    ("devops-ci-start", "Контейнеризация и первый CI/CD", "От Notes API в Compose до минимального GitHub Actions с тестами и ограниченными правами.", "CI/CD"),
    ("devops-ci-advanced", "CI: runners, artifacts и registry", "Матрицы, изоляция, секреты, кеши, артефакты и неизменяемые образы.", "CI/CD"),
    ("devops-security-k8s", "DevSecOps и старт Kubernetes", "Reusable workflows, promotion, supply chain и первый reconciliation в kind.", "CI/CD → Kubernetes"),
    ("devops-k8s-workloads", "Kubernetes: workload, сеть и данные", "Pod, Deployment, Service, конфигурация и PostgreSQL с постоянным хранилищем.", "Kubernetes"),
    ("devops-k8s-internals", "Kubernetes: надёжность и Hard Way", "Resources, probes, RBAC, NetworkPolicy, PKI, etcd и итоговый rollout.", "Kubernetes"),
    ("devops-terraform", "Terraform: ресурсы и state", "Декларативная инфраструктура, зависимости, drift, удалённый state и модули.", "Инфраструктура"),
    ("devops-env-ansible", "Environments и Ansible", "Многосредовая инфраструктура, inventory, playbooks, handlers и идемпотентность.", "Инфраструктура"),
    ("devops-observe-start", "Ansible, метрики и журналы", "Roles, Vault, Prometheus, Grafana и приватные структурированные журналы.", "Эксплуатация"),
    ("devops-helm-otel", "OpenTelemetry и Helm", "Связанные traces, оповещения, charts и multi-environment выпуск одного digest.", "Эксплуатация"),
    ("devops-production-gitops", "Production design и GitOps", "HA, стоимость, DR, Argo CD, reconcile и безопасные sync-политики.", "Эксплуатация"),
    ("devops-capstone", "GitOps, Game Day и защита", "Сквозной GitOps, ответственный AI, incident response, восстановление и защита Notes API.", "Итоговый проект"),
]

SOURCES = {
    "roadmap": ("DevOps Roadmap 2026", "Milan Milanović", "Карта областей DevOps", "https://github.com/milanm/DevOps-Roadmap"),
    "90days": ("90DaysOfDevOps · 2026", "TrainWithShubham", "Ежедневная практика и доказательства", "https://github.com/TrainWithShubham/90DaysOfDevOps"),
    "git": ("Pro Git", "Scott Chacon и Ben Straub", "Модель Git и совместная работа", "https://git-scm.com/book/en/v2"),
    "linux": ("Linux man-pages", "Linux kernel community", "Процессы, права и системные вызовы", "https://www.kernel.org/doc/man-pages/"),
    "systemd": ("systemd documentation", "systemd project", "Units, жизненный цикл и журналы", "https://systemd.io/"),
    "bash": ("Bash Reference Manual", "GNU", "Кавычки, статусы, конвейеры и функции", "https://www.gnu.org/software/bash/manual/"),
    "python": ("Python 3 documentation", "Python Software Foundation", "Исключения, HTTP, subprocess и тестируемая автоматизация", "https://docs.python.org/3/"),
    "docker": ("Docker Build best practices", "Docker", "Слои, контекст, multi-stage и non-root", "https://docs.docker.com/build/building/best-practices/"),
    "github": ("GitHub Actions · Secure use", "GitHub", "Минимальные права, закрепление зависимостей и секреты", "https://docs.github.com/en/actions/reference/security/secure-use"),
    "gitlab": ("GitLab CI/CD pipelines", "GitLab", "Stages, jobs, needs, artifacts и environments", "https://docs.gitlab.com/ci/pipelines/"),
    "k8s": ("Kubernetes concepts", "Kubernetes project", "Декларативные объекты и контуры согласования", "https://kubernetes.io/docs/concepts/"),
    "hardway": ("Kubernetes The Hard Way", "Mustufa / Kelsey Hightower", "PKI, etcd, control plane, workers и smoke tests", "https://github.com/mustufa5689/kubernetes-the-hard-way"),
    "terraform": ("Terraform state", "HashiCorp", "State, locking и удалённое хранение", "https://developer.hashicorp.com/terraform/language/state"),
    "ansible": ("Ansible playbooks", "Ansible community", "Модули, handlers, роли и идемпотентность", "https://docs.ansible.com/ansible/latest/playbook_guide/playbooks_intro.html"),
    "sre": ("Google SRE Workbook", "Google SRE", "SLO, error budget, оповещения и инциденты", "https://sre.google/workbook/table-of-contents/"),
    "otel": ("OpenTelemetry signals", "OpenTelemetry", "Metrics, logs, traces, baggage и контекст", "https://opentelemetry.io/docs/concepts/signals/"),
    "helm": ("Helm documentation", "Helm project", "Charts, values, releases и rollback", "https://helm.sh/docs/"),
    "argo": ("Argo CD automated sync", "Argo project", "Reconcile, prune и self-healing", "https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/"),
    "security": ("OWASP DevSecOps Guideline", "OWASP", "Threat model, безопасность pipeline и supply chain", "https://owasp.org/www-project-devsecops-guideline/"),
    "network": ("Cloudflare Learning · OSI", "Cloudflare", "Уровни сети и границы диагностики", "https://www.cloudflare.com/learning/ddos/glossary/open-systems-interconnection-model-osi/"),
    "nginx": ("NGINX documentation", "NGINX", "Reverse proxy, upstream и health", "https://nginx.org/en/docs/"),
}


def reading_for(key, day):
    book, author, chapter, url = SOURCES[key]
    return {"book": book, "author": author, "chapter": chapter, "url": url,
            "takeaway": day.get("takeaway", day["limit"])}


def build_lesson(day):
    number = day["day"]
    lab = day.get("lab")
    lesson = {
        "id": f"devops-d{number:02d}", "day": number, "title": day["title"],
        "topic": day["topic"], "minutes": 180 if lab else 120,
        "lead": day["lead"], "course": "devops",
        "level": 3 if lab else 1,
        "skill": day["topic"],
        "theory": [
            {"title": day.get("modelTitle", "Сначала — модель системы"), "text": day["model"],
             **({"diagram": day["diagram"]} if "diagram" in day else {})},
            {"title": day.get("mechanismTitle", "Как это работает и как проверить"), "text": day["mechanism"],
             **({"code": day["code"]} if "code" in day else {})},
            {"title": "Граница решения и типичный сбой", "text": day["limit"]},
        ],
        "reading": reading_for(day["reading"], day),
        "hints": day.get("hints", [day["limit"]]),
    }
    if lab:
        criteria = day.get("criteria", [
            f"Выполнен сценарий «{day['title']}»; основной результат подтверждён воспроизводимой командой, тестом или отчётом.",
            "Воспроизведён оговорённый сбой; причина доказана наблюдением, а исправление проверено повторным запуском.",
            "README содержит прогноз, sanitized-доказательства и границу вывода; учебный стенд остановлен или очищен.",
        ])
        lesson.update({
            "kind": "lab", "activityTitle": f"Лаборатория L{lab:02d} · доказательство результата",
            "task": day["task"], "labCriteria": criteria,
            "starter": json.dumps({"evidence": "", "reflection": "", "checks": []}, ensure_ascii=False),
            "attachment": {"label": f"Открыть полное руководство L{lab:02d}", "url": f"/assets/devops-labs/L{lab:02d}.md"},
        })
    else:
        answer = (number * 3) % 4
        options = day["distractors"][:]
        options.insert(answer, day["correct"])
        explanation = day.get("explanation", f"{day['correct']} {day['limit']}")
        wrong = day.get("wrong", day["limit"])
        lesson.update({
            "kind": "choice", "activityTitle": "Проверь инженерную модель",
            "task": day["question"], "options": options, "answer": answer,
            "explanation": explanation,
            "feedback": [wrong if index != answer else explanation for index in range(4)],
        })
    if "attachment" in day:
        lesson["attachment"] = day["attachment"]
    return lesson


def main():
    assert [day["day"] for day in DAYS] == list(range(1, len(DAYS) + 1)), "Day IDs must be contiguous"
    ids = [block[0] for block in BLOCKS]
    assert len(ids) == len(set(ids)) == 18
    for index, (block_id, title, description, stage) in enumerate(BLOCKS):
        entries = DAYS[index * 5:(index + 1) * 5]
        if not entries:
            continue
        source_key = "hardway" if index == 11 else "90days" if index in {0, 1, 2, 3} else "roadmap"
        source_title, _, _, source_url = SOURCES[source_key]
        block = {
            "id": block_id, "course": "devops", "title": title, "description": description,
            "stage": stage, "days": f"Дни {entries[0]['day']}–{entries[-1]['day']}",
            "source": source_title, "sourceUrl": source_url,
            "lessons": [build_lesson(day) for day in entries],
        }
        target = ROOT / "content" / f"10-devops-{index + 1:02d}.json"
        target.write_text(json.dumps(block, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Built {len(DAYS)} DevOps lessons in {(len(DAYS) + 4) // 5} blocks")


if __name__ == "__main__":
    main()
