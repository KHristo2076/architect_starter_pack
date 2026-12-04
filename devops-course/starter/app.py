"""Small Notes API used by the DevOps course labs."""
from __future__ import annotations

import json
import os
import time
from typing import Any

from flask import Flask, Response, g, jsonify, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
import psycopg

app = Flask(__name__)
HTTP_REQUESTS = Counter("notes_http_requests_total", "HTTP requests", ["method", "endpoint", "status"])
HTTP_LATENCY = Histogram("notes_http_request_duration_seconds", "HTTP request latency", ["method", "endpoint"])


def database_url() -> str:
    return os.environ.get("DATABASE_URL", "postgresql://notes:notes@127.0.0.1:5432/notes")


def db_connect():
    return psycopg.connect(database_url(), connect_timeout=int(os.environ.get("DB_CONNECT_TIMEOUT", "2")))


def init_db() -> None:
    with db_connect() as connection:
        with connection.cursor() as cursor:
            cursor.execute("CREATE TABLE IF NOT EXISTS notes (id BIGSERIAL PRIMARY KEY, text VARCHAR(500) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())")


def log_event(event: str, **fields: Any) -> None:
    print(json.dumps({"event": event, "service": "notes-api", **fields}, ensure_ascii=False), flush=True)


@app.before_request
def start_timer() -> None:
    g.started = time.perf_counter()


@app.after_request
def observe(response: Response) -> Response:
    endpoint = request.url_rule.rule if request.url_rule else "unmatched"
    elapsed = max(0.0, time.perf_counter() - getattr(g, "started", time.perf_counter()))
    HTTP_REQUESTS.labels(request.method, endpoint, str(response.status_code)).inc()
    HTTP_LATENCY.labels(request.method, endpoint).observe(elapsed)
    trace_parts = request.headers.get("traceparent", "").split("-")
    trace_id = trace_parts[2] if len(trace_parts) > 2 else None
    log_event("http_request", method=request.method, route=endpoint, status=response.status_code,
              duration_ms=round(elapsed * 1000, 2), trace_id=trace_id)
    return response


@app.get("/")
def index():
    return jsonify(service="notes-api", version=os.environ.get("APP_VERSION", "dev"),
                   commit=os.environ.get("APP_COMMIT", "working-tree"))


@app.get("/health/live")
def live():
    return jsonify(status="ok")


@app.get("/health/ready")
def ready():
    if os.environ.get("DB_REQUIRED", "false").lower() != "true":
        return jsonify(status="ready", database="not-required")
    try:
        with db_connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        return jsonify(status="ready", database="ok")
    except psycopg.Error:
        log_event("readiness_failed", dependency="postgresql")
        return jsonify(status="not-ready", database="unavailable"), 503


@app.post("/notes")
def create_note():
    if not request.is_json:
        return jsonify(error="expected application/json"), 415
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("text"), str):
        return jsonify(error="field text must be a string"), 400
    text = payload["text"].strip()
    if not 1 <= len(text) <= 500:
        return jsonify(error="text length must be between 1 and 500 characters"), 400
    try:
        init_db()
        with db_connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("INSERT INTO notes (text) VALUES (%s) RETURNING id, text, created_at", (text,))
                row = cursor.fetchone()
        return jsonify(id=row[0], text=row[1], created_at=row[2].isoformat()), 201
    except psycopg.Error:
        log_event("database_operation_failed", operation="create_note")
        return jsonify(error="database unavailable"), 503


@app.get("/notes")
def list_notes():
    try:
        init_db()
        with db_connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT id, text, created_at FROM notes ORDER BY id LIMIT 100")
                rows = cursor.fetchall()
        return jsonify(items=[{"id": row[0], "text": row[1], "created_at": row[2].isoformat()} for row in rows])
    except psycopg.Error:
        log_event("database_operation_failed", operation="list_notes")
        return jsonify(error="database unavailable"), 503


@app.get("/notes/<int:note_id>")
def get_note(note_id: int):
    try:
        init_db()
        with db_connect() as connection:
            with connection.cursor() as cursor:
                cursor.execute("SELECT id, text, created_at FROM notes WHERE id = %s", (note_id,))
                row = cursor.fetchone()
        if row is None:
            return jsonify(error="note not found"), 404
        return jsonify(id=row[0], text=row[1], created_at=row[2].isoformat())
    except psycopg.Error:
        log_event("database_operation_failed", operation="get_note")
        return jsonify(error="database unavailable"), 503


@app.post("/simulate/error")
def simulate_error():
    if os.environ.get("ENABLE_FAULTS", "false").lower() != "true":
        return jsonify(error="not found"), 404
    return jsonify(error="controlled training failure"), 500


@app.get("/metrics")
def metrics():
    return Response(generate_latest(), mimetype=CONTENT_TYPE_LATEST)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
