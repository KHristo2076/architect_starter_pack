"""Reproducible per-stage request timing model: DNS, TCP, TLS and time to first byte.

Each scenario is versioned; a measurement is fully determined by scenario and parameters,
so the student can change one parameter, repeat the request and compare protocols.
"""

BASE = "/lab/timing"
VERSION = 1

SCENARIOS = {
    "slow-dns": {
        "title": "Медленный резолвер",
        "story": "Покупатель ждёт страницу кассы почти секунду. Касса отвечает быстро, "
                 "но браузер долго не может начать запрос.",
        "base": {"dns": 800, "tcp": 40, "tls": 85, "ttfb": 55},
    },
    "slow-server": {
        "title": "Касса долго считает",
        "story": "Та же страница кассы в другом городе. Адрес и соединение устанавливаются "
                 "быстро, а ответ сервера приходит с задержкой.",
        "base": {"dns": 25, "tcp": 40, "tls": 85, "ttfb": 900},
    },
    "far-datacenter": {
        "title": "Дальний дата-центр",
        "story": "Касса развёрнута в другом регионе. Каждый сетевой шаг дороже обычного, "
                 "особенно установление защищённого канала.",
        "base": {"dns": 30, "tcp": 180, "tls": 420, "ttfb": 90},
    },
}

STAGE_LABELS = (
    ("dns", "DNS · поиск адреса"),
    ("tcp", "TCP · соединение"),
    ("tls", "TLS · защищённый канал"),
    ("ttfb", "TTFB · ожидание ответа сервера"),
)


def measure(data):
    scenario = data.get("scenario")
    if scenario not in SCENARIOS:
        return None
    dns_cache = data.get("dnsCache") is True
    keep_alive = data.get("keepAlive") is True
    base = SCENARIOS[scenario]["base"]
    values = dict(base)
    notes = []
    if dns_cache:
        values["dns"] = 1
        notes.append("DNS-кэш включён: адрес уже известен, обращения к резолверу нет.")
    if keep_alive:
        values["tcp"] = 0
        values["tls"] = 0
        notes.append("Keep-alive: модель повторного запроса по уже установленному соединению, "
                     "TCP и TLS не повторяются.")
    stages = [{"id": key, "label": label, "ms": values[key]} for key, label in STAGE_LABELS]
    run = f"{scenario}/v{VERSION}/" + ("c" if dns_cache else "-") + ("k" if keep_alive else "-")
    return {
        "protocol": "timing/v1",
        "run": run,
        "scenario": scenario,
        "scenarioTitle": SCENARIOS[scenario]["title"],
        "story": SCENARIOS[scenario]["story"],
        "version": VERSION,
        "params": {"dnsCache": dns_cache, "keepAlive": keep_alive},
        "request": "GET https://tickets.example/events",
        "stages": stages,
        "total_ms": sum(values.values()),
        "notes": notes,
    }
