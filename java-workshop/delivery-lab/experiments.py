"""Fixed experiments on the two release artifacts; no host Docker access."""
from contextlib import closing
from http.client import HTTPConnection, HTTPException
import json
import sqlite3


HOSTS = {"stable": "release-stable", "candidate": "release-candidate"}
BATCH_SIZE = 40


class DeskUnavailable(Exception):
    pass


def desk(role, path, profile="healthy", extra=None):
    headers = {"X-Lab-Profile": profile, **(extra or {})}
    with closing(HTTPConnection(HOSTS[role], 8080, timeout=2)) as connection:
        try:
            connection.request("GET", path, headers=headers)
            reply = connection.getresponse()
            value = json.loads(reply.read())
            return reply.status, reply.getheader("X-Release-Version"), value
        except (OSError, HTTPException, ValueError) as error:
            raise DeskUnavailable(f"Нет ответа от контейнера {HOSTS[role]}.") from error


def probes(profile):
    results = {}
    for role in HOSTS:
        try:
            live, version, _ = desk(role, "/live", profile)
            ready, _, _ = desk(role, "/ready", profile)
            results[role] = {"live": live == 200, "ready": ready == 200, "version": version}
        except DeskUnavailable:
            results[role] = {"live": False, "ready": False, "version": None}
    return results


def identity():
    availability = probes("healthy")
    services = []
    for role in HOSTS:
        code, _, info = desk(role, "/identity")
        if code != 200:
            raise DeskUnavailable(f"Не удалось прочитать паспорт {HOSTS[role]}.")
        services.append({**info, **availability[role], "role": role})
    return {"services": services,
            "note": "SHA-256 вычислен каждой JVM по байтам собственного JAR. "
                    "Поле revision содержит переданную при сборке ревизию или working-tree "
                    "для локальной сборки без привязки к Git."}


def read_old_contract(status, body, expected):
    if status != 200:
        return False, "Старый клиент не получил HTTP 200."
    if type(body.get("priceMinor")) is not int:
        return False, "Старому клиенту требуется целое поле priceMinor."
    if body["priceMinor"] != expected or body.get("currency") != "RUB":
        return False, "Цена или валюта расходятся с контрольным тарифом."
    return True, "Клиент прочитал ожидаемую цену в копейках и валюту RUB."


def measure(profile, percent, availability):
    if not availability["stable"]["ready"]:
        raise DeskUnavailable("Базовая касса пока не готова к запросам.")
    counts = {role: {"role": role, "version": availability[role]["version"], "requests": 0,
                     "httpOk": 0, "compatible": 0, "failures": 0} for role in HOSTS}
    excluded = 0
    examples = {}
    for index in range(BATCH_SIZE):
        # The same sequence of fares and slots in each phase makes the samples comparable.
        planned_candidate = index % 5 < percent // 20
        role = "candidate" if planned_candidate else "stable"
        if planned_candidate and not availability["candidate"]["ready"]:
            role = "stable"
            excluded += 1
        half = (index // 5) % 2 == 1
        fare = "HALF" if half else "FULL"
        try:
            status, version, body = desk(role, "/quote/" + fare.lower(), profile)
        except DeskUnavailable:
            status, version, body = 0, None, {}
        compatible, reason = read_old_contract(status, body, 6000 if half else 12000)
        summary = counts[role]
        summary["requests"] += 1
        summary["httpOk"] += status == 200
        summary["compatible"] += compatible
        summary["failures"] += not compatible
        key = (role, fare, status, compatible)
        if key not in examples:
            examples[key] = {"role": role, "version": version, "fare": fare, "status": status,
                             "body": body, "compatible": compatible, "reason": reason}
    totals = {key: sum(row[key] for row in counts.values()) for key in ("httpOk", "compatible", "failures")}
    return {"requestedCandidatePercent": percent, "total": BATCH_SIZE, **totals,
            "routes": {role: count["requests"] for role, count in counts.items()},
            "excluded": excluded, "byVersion": list(counts.values()), "examples": list(examples.values())}


def as_rows(pairs):
    return [{"booking": booking, "priceMinor": price} for booking, price in pairs]


def migration(mode):
    seeded = [("TF-101", 12000), ("TF-102", 6000)]
    new_booking = ("TF-103", 9000)
    steps = []
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE bookings (booking TEXT PRIMARY KEY, price_minor INTEGER NOT NULL)")
        db.executemany("INSERT INTO bookings VALUES (?, ?)", seeded)
        db.commit()
        before = db.execute("SELECT booking,price_minor FROM bookings ORDER BY booking").fetchall()
        steps.append({"name": "Исходная схема", "version": "v1", "ok": before == seeded,
                      "detail": "В price_minor записаны 12 000 и 6 000 копеек."})
        with db:
            if mode == "expand":
                db.execute("ALTER TABLE bookings ADD COLUMN amount_minor INTEGER")
                db.execute("UPDATE bookings SET amount_minor=price_minor")
                change = "Добавили amount_minor и перенесли прежние цены, сохранив price_minor."
            else:
                db.execute("ALTER TABLE bookings RENAME COLUMN price_minor TO amount_minor")
                change = "Переименовали price_minor в amount_minor. Значения остались в строках."
        columns = [row[1] for row in db.execute("PRAGMA table_info(bookings)")]
        steps.append({"name": "Миграция", "version": "SQL", "ok": True, "detail": change})
        header = {"X-Legacy-Column": "present" if "price_minor" in columns else "absent"}
        old_code, _, old = desk("stable", "/store", extra=header)
        new_code, _, new = desk("candidate", "/store", extra=header)
        if (old_code, new_code) != (200, 200):
            raise DeskUnavailable("Одна из касс не вернула свою версию SQL.")
        # Execute each artifact's actual storage contract on this run's independent database.
        def test_reader(query, expected):
            try:
                rows = db.execute(query).fetchall()
            except sqlite3.OperationalError as error:
                return False, f"{query} · SQLite: {error}"
            return rows == expected, f"{query} · Получено строк: {len(rows)}."

        old_ok, detail = test_reader(old["read"], before)
        steps.append({"name": "Старая касса на новой схеме", "version": "v1", "ok": old_ok, "detail": detail})
        values = (*new_booking, new_booking[1]) if new["dualWrite"] else new_booking
        with db:
            db.execute(new["write"], values)
        new_ok, detail = test_reader(new["read"], [*before, new_booking])
        steps.append({"name": "Новая касса записала TF-103 и перечитала брони", "version": "v2", "ok": new_ok,
                      "detail": new["write"] + " · " + detail})
        confirmed = [*before, new_booking]
        rollback_read_ok, detail = test_reader(old["read"], confirmed)
        steps.append({"name": "После возврата v1 читает подтверждённые брони", "version": "v1",
                      "ok": rollback_read_ok, "detail": detail})
        next_booking = ("TF-104", 3000)
        try:
            with db:
                db.execute(old["write"], next_booking)
            confirmed.append(next_booking)
            rollback_write_ok = True
            detail = old["write"] + " · Подтверждена TF-104 на 3 000 копеек."
        except sqlite3.OperationalError as error:
            rollback_write_ok = False
            detail = f"{old['write']} · SQLite: {error}. Бронь TF-104 не подтверждена."
        steps.append({"name": "После возврата v1 оформляет TF-104", "version": "v1",
                      "ok": rollback_write_ok, "detail": detail})
        old_final, detail = test_reader(old["read"], confirmed)
        steps.append({"name": "v1 сверяет все подтверждения", "version": "v1", "ok": old_final, "detail": detail})
        new_final, detail = test_reader(new["read"], confirmed)
        steps.append({"name": "v2 сверяет все подтверждения", "version": "v2", "ok": new_final, "detail": detail})
        if "price_minor" in columns:
            # A v1 write leaves amount_minor NULL. Compare the effective amount from the two columns.
            after = db.execute("SELECT booking,COALESCE(amount_minor,price_minor) FROM bookings ORDER BY booking").fetchall()
        else:
            after = db.execute("SELECT booking,amount_minor FROM bookings ORDER BY booking").fetchall()
    return {"mode": mode, "steps": steps, "before": as_rows(before), "after": as_rows(after),
            "oldReadOk": old_ok, "newReadOk": new_ok, "rollbackReadOk": rollback_read_ok,
            "rollbackWriteOk": rollback_write_ok, "finalV1ReadOk": old_final, "finalV2ReadOk": new_final,
            "rollbackOk": rollback_read_ok and rollback_write_ok and old_final and new_final,
            "preserved": after == confirmed, "totalMinor": sum(amount for _, amount in after), "columns": columns}
