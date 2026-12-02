"""Local capstone workbench. Notes and pinned experiment results survive restarts."""
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import BoundedSemaphore
from urllib.parse import urlsplit
from uuid import uuid4
import json
import mimetypes
import os
import sqlite3
import time

from migration import run_migration
from rehearsal import run_order, run_load

STATIC = Path(__file__).resolve().parent / "ui"
DB = os.getenv("CAPSTONE_DB", "/data/defense.sqlite3")
EXPERIMENTS = {
    "order": (run_order, ("normal", "lost", "expired", "offline")),
    "load": (run_load, ("one", "four")),
    "migration": (run_migration, ("clean", "resume", "mismatch", "return")),
}
FIELDS = {"requirements", "design", "decision", "measurements", "mapping", "switch", "risks", "audience"}
SLOTS = BoundedSemaphore(3)


class Problem(Exception):
    def __init__(self, code, message):
        self.code = code
        super().__init__(message)


def setup():
    with closing(sqlite3.connect(DB)) as db, db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS notes (field TEXT PRIMARY KEY, body TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, kind TEXT NOT NULL, mode TEXT NOT NULL,
              observed TEXT NOT NULL, created INTEGER NOT NULL, pinned INTEGER NOT NULL DEFAULT 0, payload TEXT NOT NULL);
        """)


def notebook(db):
    notes = dict(db.execute("SELECT field,body FROM notes"))
    evidence = [{"id": i, "kind": k, "mode": m, "observed": t, "result": json.loads(p)}
                for i,k,m,t,p in db.execute("SELECT id,kind,mode,observed,payload FROM runs WHERE pinned=1 ORDER BY created,rowid")]
    return {"notes": notes, "evidence": evidence}


class Workbench(BaseHTTPRequestHandler):
    timeout = 10

    def log_message(self, *args):
        pass

    def reply(self, code, body, mime="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            return self.reply(200, {"status":"ok"})
        if path == "/api/defense":
            with closing(sqlite3.connect(DB)) as db:
                return self.reply(200, notebook(db))
        file = STATIC / ("index.html" if path == "/" else path.lstrip("/"))
        if not file.resolve().is_relative_to(STATIC) or not file.is_file():
            return self.reply(404, {"error":"Страница не найдена."})
        self.reply(200, file.read_bytes(), mimetypes.guess_type(file.name)[0] or "application/octet-stream")

    def body(self):
        if self.headers.get_content_type() != "application/json":
            raise Problem(415, "Для этой операции нужен JSON.")
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= 180000:
            raise Problem(400, "Проверь размер запроса.")
        value = json.loads(self.rfile.read(size))
        if not isinstance(value, dict):
            raise Problem(400, "Проверь параметры запроса.")
        return value

    def execute(self, path, data):
        if path == "/api/run":
            kind, mode = data.get("kind"), data.get("mode")
            if not isinstance(kind, str) or kind not in EXPERIMENTS or mode not in EXPERIMENTS[kind][1]:
                raise Problem(400, "Выбери один из учебных сценариев.")
            if not SLOTS.acquire(blocking=False):
                raise Problem(429, "Три опыта уже идут. Повтори запуск через несколько секунд.")
            try:
                result = EXPERIMENTS[kind][0](mode)
            finally:
                SLOTS.release()
            run_id = str(uuid4())
            observed = datetime.now(timezone.utc).isoformat(timespec="seconds")
            now = int(time.time())
            with closing(sqlite3.connect(DB)) as db, db:
                db.execute("DELETE FROM runs WHERE pinned=0 AND created<?", (now-86400,))
                db.execute("INSERT INTO runs (id,kind,mode,observed,created,payload) VALUES (?,?,?,?,?,?)",
                           (run_id,kind,mode,observed,now,json.dumps(result,ensure_ascii=False)))
            return {"id": run_id, "kind": kind, "mode": mode, "observed": observed, "result": result}
        if path == "/api/attach":
            with closing(sqlite3.connect(DB)) as db, db:
                if not isinstance(data.get("id"), str) or not db.execute("UPDATE runs SET pinned=1 WHERE id=?", (data["id"],)).rowcount:
                    raise Problem(404, "Протокол не найден. Повтори опыт.")
            return {"saved": True}
        if path == "/api/notes":
            changes, before = data.get("changes"), data.get("before")
            if (not isinstance(changes, dict) or not changes or not set(changes) <= FIELDS
                    or not isinstance(before, dict) or set(changes) != set(before)
                    or any(not isinstance(v,str) or len(v)>4000 for v in [*changes.values(),*before.values()])):
                raise Problem(400, "Каждое поле должно содержать до 4000 символов.")
            with closing(sqlite3.connect(DB)) as db, db:
                db.execute("BEGIN IMMEDIATE")
                saved = dict(db.execute("SELECT field,body FROM notes"))
                for field, text in changes.items():
                    if saved.get(field,"") not in (before[field], text):
                        raise Problem(409, "Раздел изменён в другой вкладке. Скачай свой черновик и открой сохранённую версию для сравнения.")
                db.executemany("INSERT INTO notes VALUES(?,?) ON CONFLICT(field) DO UPDATE SET body=excluded.body", changes.items())
            return {"saved": True}
        raise Problem(404, "Операция не найдена.")

    def do_POST(self):
        try:
            value = self.execute(urlsplit(self.path).path, self.body())
            self.reply(200, value)
        except Problem as error:
            self.reply(error.code, {"error": str(error)})
        except (ValueError, RecursionError):
            self.reply(400, {"error":"Проверь параметры запроса."})
        except (OSError, sqlite3.Error, RuntimeError) as error:
            print(type(error).__name__, str(error), flush=True)
            self.reply(503, {"error":"Не удалось завершить опыт. Проверь состояние стенда и повтори запуск."})


if __name__ == "__main__":
    setup()
    ThreadingHTTPServer(("",8080), Workbench).serve_forever()
