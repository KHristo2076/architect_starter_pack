"""A small HTTP booking service with a separate SQLite store for the practice hall."""
from contextlib import closing
from http.cookies import CookieError, SimpleCookie
import json
import re
import secrets
import sqlite3
import time


DATABASE = "/data/http-lab.sqlite3"
BASE = "/lab/http"
SEATS = ("A1", "A2", "B1", "B2")
KEY = re.compile(r"[A-Za-z0-9._:-]{1,80}")
BOOKING_ID = re.compile(r"b-[a-f0-9]{12}")
SESSION_AGE = 86400
MAX_BODY = 8192
NO_BODY = object()


class Problem(Exception):
    def __init__(self, status, code, message, headers=None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.headers = headers or {}


def connect():
    db = sqlite3.connect(DATABASE, timeout=5)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    return db


def initialize():
    with closing(connect()) as db:
        db.execute("PRAGMA journal_mode=WAL")
        db.executescript("""
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS bookings (
                session TEXT NOT NULL REFERENCES sessions(token) ON DELETE CASCADE,
                id TEXT NOT NULL, seat TEXT NOT NULL, request_key TEXT,
                PRIMARY KEY (session, id), UNIQUE(session, seat), UNIQUE(session, request_key)
            );
        """)


def session(db, cookie_header):
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires <= ?", (now,))
    cookie = SimpleCookie()
    try:
        cookie.load(cookie_header or "")
    except CookieError:
        pass
    value = cookie.get("ticketflow_lab")
    if value and re.fullmatch(r"[a-zA-Z0-9_-]{32}", value.value):
        if db.execute("SELECT 1 FROM sessions WHERE token = ?", (value.value,)).fetchone():
            return value.value, {}
    token = secrets.token_urlsafe(24)
    db.execute("INSERT INTO sessions VALUES (?, ?)", (token, now + SESSION_AGE))
    cookie_value = f"ticketflow_lab={token}; Path={BASE}; HttpOnly; SameSite=Strict; Max-Age={SESSION_AGE}"
    return token, {"Set-Cookie": cookie_value}


def invalid_json(_):
    raise ValueError("Invalid JSON number")


def read_payload(handler, *, optional=False):
    lengths = handler.headers.get_all("Content-Length", [])
    if handler.headers.get("Transfer-Encoding") or len(lengths) > 1:
        raise Problem(400, "invalid_json", "Для запроса укажи один размер тела в байтах.")
    try:
        size = int(lengths[0]) if lengths else 0
    except ValueError:
        raise Problem(400, "invalid_json", "Некорректный Content-Length.")
    if size < 0:
        raise Problem(400, "invalid_json", "Некорректный Content-Length.")
    if size > MAX_BODY:
        raise Problem(413, "body_too_large", "Размер запроса больше 8 КиБ.")
    if optional and size == 0:
        return NO_BODY
    if handler.headers.get_content_type() != "application/json":
        raise Problem(415, "unsupported_media_type", "Передай Content-Type: application/json.")
    try:
        encoded = handler.rfile.read(size)
        return json.loads(encoded.decode("utf-8"), parse_constant=invalid_json)
    except (ValueError, UnicodeError, RecursionError):
        raise Problem(400, "invalid_json", "Тело запроса должно содержать корректный JSON в UTF-8.")


def booking_body(row_id, seat):
    return {"id": row_id, "eventId": "concert", "seat": seat, "status": "BOOKED"}


def reserve(db, token, seat, key):
    if key is not None:
        previous = db.execute("SELECT id, seat FROM bookings WHERE session=? AND request_key=?", (token, key)).fetchone()
        if previous:
            if previous["seat"] != seat:
                raise Problem(409, "key_conflict", "Этот ключ уже использован для другого запроса.")
            return 201, booking_body(previous["id"], seat), {
                "Location": BASE + "/bookings/" + previous["id"], "Idempotency-Replayed": "true"
            }
    if db.execute("SELECT 1 FROM bookings WHERE session=? AND seat=?", (token, seat)).fetchone():
        raise Problem(409, "seat_taken", "Это место уже забронировано.")
    row_id = "b-" + secrets.token_hex(6)
    while db.execute("SELECT 1 FROM bookings WHERE session=? AND id=?", (token, row_id)).fetchone():
        row_id = "b-" + secrets.token_hex(6)
    db.execute("INSERT INTO bookings VALUES (?, ?, ?, ?)", (token, row_id, seat, key))
    return 201, booking_body(row_id, seat), {"Location": BASE + "/bookings/" + row_id}


def transact(db, token, operation, value, key):
    if operation == "reserve":
        return reserve(db, token, value, key)
    if operation == "reset":
        db.execute("DELETE FROM bookings WHERE session=?", (token,))
        return 200, {"reset": True}, {}
    if operation == "lookup":
        row = db.execute("SELECT id, seat FROM bookings WHERE session=? AND id=?", (token, value)).fetchone()
        if not row:
            raise Problem(404, "not_found", "Бронь не найдена в этом учебном зале.")
        return 200, booking_body(row["id"], row["seat"]), {}
    taken = {r["seat"] for r in db.execute("SELECT seat FROM bookings WHERE session=?", (token,))}
    seats = [{"id": seat, "status": "BOOKED" if seat in taken else "FREE"} for seat in SEATS]
    return 200, {"events": [{"id": "concert", "title": "Вечер TicketFlow", "seats": seats}]}, {}


def read_request(handler, path):
    method = handler.command
    value, key = None, None
    if path == BASE + "/events":
        operation, allowed = "list", ("GET", "HEAD")
    elif path == BASE + "/reset":
        operation, allowed = "reset", ("POST",)
    elif path == BASE + "/bookings":
        operation, allowed = "reserve", ("POST",)
    elif path.startswith(BASE + "/bookings/") and BOOKING_ID.fullmatch(path.rsplit("/", 1)[-1]) and path.count("/") == 4:
        operation, allowed, value = "lookup", ("GET", "HEAD"), path.rsplit("/", 1)[-1]
    else:
        raise Problem(404, "not_found", "Такого ресурса учебной кассы нет.")
    if method not in allowed:
        raise Problem(405, "method_not_allowed", "Ресурс не поддерживает этот метод.", {"Allow": ", ".join(allowed)})
    if method == "POST":
        origin = handler.headers.get("Origin")
        if origin is not None and origin != "http://" + handler.headers["Host"]:
            raise Problem(403, "forbidden", "Отправь запрос с учебного сайта.")
        if operation == "reserve":
            body = read_payload(handler)
            if (not isinstance(body, dict) or set(body) != {"eventId", "seat"}
                    or body["eventId"] != "concert" or body["seat"] not in SEATS):
                raise Problem(422, "invalid_booking", "Нужны eventId со значением concert и seat со значением A1, A2, B1 или B2.")
            value = body["seat"]
            keys = handler.headers.get_all("Idempotency-Key", [])
            if len(keys) > 1 or (keys and not KEY.fullmatch(keys[0])):
                raise Problem(422, "invalid_key", "Ключ должен содержать 1–80 латинских букв, цифр или знаков . _ : -.")
            key = keys[0] if keys else None
        else:
            body = read_payload(handler, optional=True)
            if body is not NO_BODY and body != {}:
                raise Problem(422, "invalid_reset", "Для сброса отправь пустое тело или объект {}.")
    return operation, value, key


def handle(handler, path):
    session_headers = {}
    try:
        operation, value, key = read_request(handler, path)
        with closing(connect()) as db, db:
            # One transaction resolves the key and claims the seat, including racing clients.
            db.execute("BEGIN IMMEDIATE")
            token, session_headers = session(db, handler.headers.get("Cookie"))
            try:
                status, body, headers = transact(db, token, operation, value, key)
            except Problem as error:
                status, body, headers = error.status, {"code": error.code, "message": str(error)}, error.headers
    except Problem as error:
        status, body, headers = error.status, {"code": error.code, "message": str(error)}, error.headers
    handler.json(body, status, {**session_headers, **headers})
