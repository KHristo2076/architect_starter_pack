"""Isolated payment fixture. A lost response happens after the ledger commits."""
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import re
import socket
import sqlite3

LEDGER = "/tmp/provider.sqlite3"
PATH = re.compile(r"/charges/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})")


class Provider(BaseHTTPRequestHandler):
    timeout = 5

    def log_message(self, *args):
        pass

    def reply(self, code, data):
        self.send_response(code)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        match = PATH.fullmatch(self.path)
        if not match or self.headers.get("Content-Length") != "5" or self.rfile.read(5) != b"12500":
            return self.reply(400, b"")
        key = match[1]
        fault = self.headers.get("X-Fixture")
        with closing(sqlite3.connect(LEDGER)) as db, db:
            db.execute("DELETE FROM ledger WHERE created < unixepoch()-7200")
            db.execute("INSERT INTO ledger(id,attempts,charged) VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET attempts=attempts+1, charged=max(charged,excluded.charged)",
                       (key, int(fault != "offline")))
        if fault == "offline":
            return self.reply(503, b"")
        if fault == "lost":
            self.close_connection = True
            self.connection.shutdown(socket.SHUT_RDWR)
            return
        self.reply(200, ("receipt-" + key).encode())

    def do_GET(self):
        if self.path == "/health":
            return self.reply(200, b"ok")
        match = PATH.fullmatch(self.path)
        if not match:
            return self.reply(404, b"")
        with closing(sqlite3.connect(LEDGER)) as db:
            row = db.execute("SELECT attempts,charged FROM ledger WHERE id=?", (match[1],)).fetchone() or (0, 0)
        self.reply(200, json.dumps({"attempts": row[0], "charges": row[1], "chargedMinor": row[1]*12500}).encode())


if __name__ == "__main__":
    with closing(sqlite3.connect(LEDGER)) as db:
        db.execute("CREATE TABLE IF NOT EXISTS ledger(id TEXT PRIMARY KEY, attempts INTEGER, charged INTEGER, created INTEGER DEFAULT (unixepoch()))")
    ThreadingHTTPServer(("", 8080), Provider).serve_forever()
