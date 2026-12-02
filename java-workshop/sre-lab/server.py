import json
import mimetypes
import os
import sqlite3
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

from restore_run import run_restore
from trace_run import ReservationHandler, run_trace


UI_DIR = Path(__file__).resolve().parent / "ui"
SLOTS = threading.BoundedSemaphore(4)
OPTIONS = {
    "/api/trace": ("mode", ("normal", "slow", "denied")),
    "/api/restore": ("copy", ("latest", "older")),
    "/api/event": ("mode", ("linked", "unlinked")),
}


class LabHandler(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, format, *args):
        # trace_run emits the selected audit fields. Raw URLs and headers stay out of logs.
        pass

    def send_bytes(self, status, content_type, body):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def send_json(self, status, data):
        self.send_bytes(status, "application/json; charset=utf-8",
                        json.dumps(data, ensure_ascii=False, allow_nan=False).encode("utf-8"))

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/health":
            self.send_json(200, {"status": "ok"})
            return
        file = UI_DIR / ("index.html" if path == "/" else path.lstrip("/"))
        if not file.resolve().is_relative_to(UI_DIR) or not file.is_file():
            self.send_json(404, {"error": "Такой страницы нет."})
            return
        content_type = mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        self.send_bytes(200, content_type, file.read_bytes())

    def do_POST(self):
        path = urlsplit(self.path).path
        if path not in OPTIONS:
            self.send_json(404, {"error": "Такого опыта нет."})
            return
        if self.headers.get_content_type() != "application/json":
            self.send_json(415, {"error": "Для запуска нужен JSON."})
            return
        try:
            size = int(self.headers.get("Content-Length", ""))
            if not 0 < size <= 1024:
                raise ValueError
            payload = json.loads(self.rfile.read(size))
            key, choices = OPTIONS[path]
            if not isinstance(payload, dict) or set(payload) - {key}:
                raise ValueError
            mode = payload.get(key, choices[0])
            if mode not in choices:
                raise ValueError
        except (ValueError, RecursionError):
            self.send_json(400, {"error": "Выбери один из режимов опыта."})
            return
        if not SLOTS.acquire(blocking=False):
            self.send_json(429, {"error": "Четыре опыта уже идут. Повтори запуск через несколько секунд."})
            return
        try:
            if path == "/api/trace":
                result = run_trace(mode, self.server.reservation_port)
            elif path == "/api/restore":
                result = run_restore(mode)
            else:
                try:
                    from event_trace import EventLabUnavailable, run_event
                except ImportError:
                    self.send_json(503, {"error": "Инструменты опыта с Kafka пока недоступны."})
                    return
                try:
                    result = run_event(mode)
                except EventLabUnavailable as error:
                    self.send_json(503, {"error": str(error)})
                    return
        except (OSError, sqlite3.Error, ValueError) as error:
            print(f"experiment_failed {type(error).__name__}", flush=True)
            self.send_json(503, {"error": "Не удалось завершить опыт. Запусти его ещё раз."})
            return
        finally:
            SLOTS.release()
        self.send_json(200, result)


def main():
    with ThreadingHTTPServer(("127.0.0.1", 0), ReservationHandler) as reservations:
        with ThreadingHTTPServer(("", int(os.getenv("PORT", "8080"))), LabHandler) as workshop:
            workshop.reservation_port = reservations.server_port
            thread = threading.Thread(target=reservations.serve_forever, daemon=True)
            thread.start()
            try:
                workshop.serve_forever()
            finally:
                reservations.shutdown()
                thread.join()


if __name__ == "__main__":
    main()
