import http.client
import json
import re
import secrets
import sqlite3
import time
from contextlib import closing
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler


def identifier(byte_count):
    while True:
        value = secrets.token_hex(byte_count)
        if value != "0" * len(value):
            return value


def span(name, service, kind, parent_id):
    return {
        "name": name, "service": service, "kind": kind,
        "spanId": identifier(8), "parentId": parent_id,
        "startNs": time.perf_counter_ns(),
    }


def finish(item, status):
    item["elapsedNs"] = time.perf_counter_ns() - item["startNs"]
    item["status"] = status


def log_event(event, item, trace_id, *, role=None, decision=None, booking_id=None, http_status=None):
    # Explicit fields keep request bodies, headers, SQL parameters and credentials out of logs.
    record = {
        "time": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
        "event": event, "service": item["service"],
        "trace_id": trace_id, "span_id": item["spanId"],
    }
    if role is not None:
        record.update(role=role, action="booking.read", decision=decision)
    if booking_id is not None:
        record["booking_id"] = booking_id
    if http_status is not None:
        record["http_status"] = http_status
    print(json.dumps(record, ensure_ascii=False), flush=True)
    return record


class ReservationHandler(BaseHTTPRequestHandler):
    """Private HTTP dependency, reachable only via loopback inside the lab."""

    def log_message(self, format, *args):
        pass

    def do_GET(self):
        if self.path != "/reservations/TF-104":
            self.send_error(404)
            return
        context = re.fullmatch(
            r"00-([0-9a-f]{32})-([0-9a-f]{16})-01",
            self.headers.get("traceparent", ""),
        )
        if context is None or any(int(value, 16) == 0 for value in context.groups()):
            self.send_error(400)
            return
        trace_id, parent_id = context.groups()
        service = span("GET /reservations/{id}", "reservations", "SERVER", parent_id)
        spans = [service]

        # Both identities are synthetic fixtures chosen by the local gateway.
        role = self.headers.get("X-Fixture-Role")
        role = role if role in ("cashier", "viewer") else "unknown"
        permitted = role == "cashier"
        logs = [log_event("access.checked", service, trace_id, role=role,
                          decision="allow" if permitted else "deny")]
        status = 403
        if permitted:
            delay_ms = 120 if self.headers.get("X-Fixture-Wait") == "120" else 0
            with closing(sqlite3.connect(":memory:")) as db:
                db.execute("CREATE TABLE bookings (id TEXT PRIMARY KEY, seat TEXT NOT NULL)")
                db.execute("INSERT INTO bookings VALUES (?, ?)", ("TF-104", "A4"))

                def wait_and_return(seat):
                    if delay_ms:
                        time.sleep(delay_ms / 1000)
                    return seat

                db.create_function("lab_wait", 1, wait_and_return)
                sql = span("SELECT bookings", "reservations", "CLIENT", service["spanId"])
                seat = db.execute(
                    "SELECT lab_wait(seat) FROM bookings WHERE id = ?", ("TF-104",)
                ).fetchone()
                finish(sql, "OK")
                spans.append(sql)
            status = 200 if seat else 404
            logs.append(log_event("booking.read", sql, trace_id, booking_id="TF-104"))
        finish(service, str(status))
        body = json.dumps({"spans": spans, "logs": logs}).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def run_trace(mode, reservation_port):
    trace_id = identifier(16)
    gateway = span("Чтение брони", "gateway", "SERVER", None)
    client = span("GET reservations", "gateway", "CLIENT", gateway["spanId"])
    traceparent = f"00-{trace_id}-{client['spanId']}-01"
    injected_ms = 120 if mode == "slow" else 0

    with closing(http.client.HTTPConnection("127.0.0.1", reservation_port, timeout=3)) as connection:
        connection.request("GET", "/reservations/TF-104", headers={
            "traceparent": traceparent,
            "X-Fixture-Role": "viewer" if mode == "denied" else "cashier",
            "X-Fixture-Wait": str(injected_ms),
        })
        response = connection.getresponse()
        details = json.loads(response.read())
        status = response.status
    finish(client, str(status))
    logs = details["logs"]
    logs.append(log_event("request.finished", gateway, trace_id, http_status=status))
    finish(gateway, str(status))

    origin = gateway["startNs"]
    spans = [gateway, client, *details["spans"]]
    for item in spans:
        item["startMs"] = round((item.pop("startNs") - origin) / 1_000_000, 3)
        item["durationMs"] = round(item.pop("elapsedNs") / 1_000_000, 3)
    return {
        "mode": mode, "traceId": trace_id, "traceparent": traceparent,
        "httpStatus": status, "injectedMs": injected_ms,
        "durationMs": gateway["durationMs"], "spans": spans, "logs": logs,
    }
