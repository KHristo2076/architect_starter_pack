import sqlite3
import tempfile
import time
from contextlib import closing
from pathlib import Path


# id, seat, price in kopecks
SALES = [
    (101, "A1", 12500), (102, "B1", 17500), (103, "B2", 17500),
    (104, "A4", 12500), (105, "C8", 20000),
]


def copy_db(source, destination):
    with closing(sqlite3.connect(destination)) as target:
        source.backup(target)


def read_bookings(db):
    return db.execute("SELECT id, seat, amount FROM bookings ORDER BY id").fetchall()


def write_sales(db, sales):
    with db:
        db.executemany("INSERT INTO bookings VALUES (?, ?, ?)", sales)


def run_restore(copy):
    snapshot_minute = 5 if copy == "latest" else 0
    failure_minute, rpo_target_min, rto_target_ms = 10, 5, 1000
    timeline = []
    with tempfile.TemporaryDirectory(prefix="ticketflow-restore-") as directory:
        root = Path(directory)
        primary = root / "primary.sqlite"
        snapshot = root / "backup.sqlite"
        restored = root / "restored.sqlite"
        with closing(sqlite3.connect(primary)) as db:
            db.execute("CREATE TABLE bookings (id INTEGER PRIMARY KEY, seat TEXT UNIQUE NOT NULL, "
                       "amount INTEGER NOT NULL CHECK (amount > 0))")
            write_sales(db, SALES[:3])
            timeline.append({"minute": 0, "label": "Подтверждены брони 101, 102 и 103"})
            if snapshot_minute == 0:
                copy_db(db, snapshot)
                timeline.append({"minute": 0, "label": "Записана выбранная резервная копия"})
            write_sales(db, SALES[3:4])
            timeline.append({"minute": 4, "label": "Подтверждена бронь 104"})
            if snapshot_minute == 5:
                copy_db(db, snapshot)
                timeline.append({"minute": 5, "label": "Записана выбранная резервная копия"})
            write_sales(db, SALES[4:])
            timeline.append({"minute": 9, "label": "Подтверждена бронь 105"})
            before_ids = [row[0] for row in read_bookings(db)]

        started = time.perf_counter_ns()
        primary.unlink()
        timeline.append({"minute": failure_minute, "label": "Файл учебной основной базы потерян"})
        with closing(sqlite3.connect(f"{snapshot.as_uri()}?mode=ro", uri=True)) as saved:
            copy_db(saved, restored)
        with closing(sqlite3.connect(f"{restored.as_uri()}?mode=ro", uri=True)) as db:
            integrity = "; ".join(row[0] for row in db.execute("PRAGMA integrity_check"))
            rows = read_bookings(db)
            expected = SALES[:4] if snapshot_minute == 5 else SALES[:3]
            rows_match = rows == expected
            restored_total = sum(row[2] for row in rows)
        elapsed_ns = time.perf_counter_ns() - started

    restored_ids = [row[0] for row in rows]
    gap = failure_minute - snapshot_minute
    valid = integrity == "ok" and rows_match
    return {
        "copy": copy, "snapshotMinute": snapshot_minute, "failureMinute": failure_minute,
        "rpoTargetMin": rpo_target_min, "dataGapMin": gap, "rpoMet": valid and gap <= rpo_target_min,
        "rtoTargetMs": rto_target_ms, "recoveryMs": round(elapsed_ns / 1_000_000, 3),
        "rtoMet": valid and elapsed_ns <= rto_target_ms * 1_000_000,
        "beforeIds": before_ids, "restoredIds": restored_ids,
        "lostIds": [booking for booking in before_ids if booking not in restored_ids],
        "integrity": integrity, "rowsMatch": rows_match,
        "restoredTotalCents": restored_total, "timeline": timeline,
    }
