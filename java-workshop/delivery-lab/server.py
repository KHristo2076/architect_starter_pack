"""Local release rehearsal coordinator and static UI for one bounded batch per decision."""
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import mimetypes
from pathlib import Path
import secrets
import sqlite3
import threading
from time import monotonic
from urllib.parse import urlsplit

from experiments import DeskUnavailable, identity, measure, migration, probes


UI_DIR = Path(__file__).resolve().parent / "ui"
TTL = 900
MAX_RUNS = 128
SLOTS = threading.BoundedSemaphore(4)
RUNS_LOCK = threading.Lock()
RUNS = {}
PROFILES = ("healthy", "regression", "unready")
PERCENT = {"promote": 100, "rollback": 0, "hold": 20}


class RequestError(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


@dataclass
class Run:
    profile: str
    expires: float
    result: dict | None = None
    lock: threading.Lock = field(default_factory=threading.Lock)


def start_run(profile):
    availability = probes(profile)
    baseline = measure(profile, 0, availability)
    canary = measure(profile, 20, availability)
    run_id = secrets.token_urlsafe(18)
    now = monotonic()
    with RUNS_LOCK:
        for key in list(RUNS):
            if RUNS[key].expires <= now:
                del RUNS[key]
        if len(RUNS) >= MAX_RUNS:
            raise RequestError(429, "Все места для опытов заняты. Дождись истечения одного из прогонов.")
        RUNS[run_id] = Run(profile, now + TTL)
    return {"runId": run_id, "profile": profile, "probes": availability, "baseline": baseline,
            "canary": canary, "expiresInSeconds": TTL}


def decision(run_id, choice):
    with RUNS_LOCK:
        run = RUNS.get(run_id)
    if run is None or run.expires <= monotonic():
        raise RequestError(410, "Срок этого прогона истёк. Сними новую контрольную выборку.")
    with run.lock:
        if run.result:
            if run.result["decision"] != choice:
                raise RequestError(409, "Решение по этой партии уже принято. Для другого выбора начни новый прогон.")
            return run.result
        availability = probes(run.profile)
        followup = measure(run.profile, PERCENT[choice], availability)
        run.result = {"decision": choice, "probes": availability, "followup": followup}
        return run.result


class Handler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def respond(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, data):
        self.respond(status, "application/json; charset=utf-8",
                     json.dumps(data, ensure_ascii=False).encode())

    def experiment(self, callback, *args):
        if not SLOTS.acquire(blocking=False):
            raise RequestError(429, "Сейчас выполняются четыре опыта. Повтори через несколько секунд.")
        try:
            result = callback(*args)
        except (DeskUnavailable, sqlite3.Error) as error:
            raise RequestError(503, f"Опыт временно недоступен. {error}") from error
        finally:
            SLOTS.release()
        self.send_json(200, result)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            self.send_json(200, {"status": "ok"})
        elif path == "/api/identity":
            try:
                self.experiment(identity)
            except RequestError as error:
                self.send_json(error.code, {"error": str(error)})
        else:
            file = UI_DIR / ("index.html" if path == "/" else path.lstrip("/"))
            if not file.resolve().is_relative_to(UI_DIR) or not file.is_file():
                self.send_json(404, {"error": "Страница не найдена."})
                return
            mime = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
            self.respond(200, mime, file.read_bytes())

    def read_json(self):
        if self.headers.get_content_type() != "application/json":
            raise RequestError(415, "Для опыта нужен JSON.")
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= 1024:
                raise ValueError
            return json.loads(self.rfile.read(size))
        except (ValueError, RecursionError):
            raise RequestError(400, "Не удалось прочитать параметры опыта.") from None

    def do_POST(self):
        try:
            path = urlsplit(self.path).path
            if path not in ("/api/rollout", "/api/migration", "/api/decision"):
                raise RequestError(404, "Опыт не найден.")
            data = self.read_json()
            if not isinstance(data, dict) or any(not isinstance(v, str) for v in data.values()):
                raise RequestError(400, "Выбери условия опыта.")
            if path == "/api/rollout" and set(data) == {"profile"} and data["profile"] in PROFILES:
                self.experiment(start_run, data["profile"])
            elif path == "/api/migration" and set(data) == {"mode"} and data["mode"] in ("expand", "contract"):
                self.experiment(migration, data["mode"])
            elif path == "/api/decision" and set(data) == {"runId", "decision"} and data["decision"] in PERCENT:
                self.experiment(decision, data["runId"], data["decision"])
            else:
                raise RequestError(400, "Неизвестное сочетание параметров.")
        except RequestError as error:
            self.send_json(error.code, {"error": str(error)})


if __name__ == "__main__":
    with ThreadingHTTPServer(("", 8080), Handler) as server:
        server.serve_forever()
