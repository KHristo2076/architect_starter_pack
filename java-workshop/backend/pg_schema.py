"""Evaluate the seat schema builder by exercising the chosen constraints in PostgreSQL."""
import json

import psycopg


def selected_clauses(lesson, draft):
    try:
        selected = json.loads(draft)
    except (ValueError, TypeError, RecursionError):
        return None
    if not isinstance(selected, dict):
        return None
    clauses = {}
    for field in lesson["ddlFields"]:
        index = selected.get(field["id"])
        if type(index) is not int or not 0 <= index < len(field["options"]):
            return None
        clauses[field["id"]] = field["options"][index]["sql"]
    return clauses


def try_insert(conn, rows):
    try:
        with conn.transaction(force_rollback=True):
            with conn.cursor() as cur:
                cur.executemany("INSERT INTO seats VALUES (%s, %s, %s)", rows)
    except psycopg.IntegrityError as error:
        return error.sqlstate
    return None


def grade_pg_schema(lesson, draft):
    clauses = selected_clauses(lesson, draft)
    if clauses is None:
        return {"passed": False, "score": 0, "summary": "Выбери вариант для каждого поля схемы.", "checks": []}

    # All fragments come from the server's lesson file. Only option indices cross the API.
    parts = ["event_id integer NOT NULL " + clauses["event"],
             "seat_no text NOT NULL", "price_cents integer " + clauses["nullable"] + " " + clauses["price"]]
    if clauses["key"]:
        parts.append(clauses["key"])
    ddl = "CREATE TEMP TABLE seats (" + ", ".join(parts) + ")"
    examples = [
        ("A1 на двух концертах", [(1, "A1", 500), (2, "A1", 500)], None,
         "Пара «концерт, кресло» различает два A1.", "Одинаковый номер кресла может встречаться на разных концертах."),
        ("Два места на одном концерте", [(1, "A1", 500), (1, "A2", 500)], None,
         "Один концерт содержит разные кресла.", "Уникальность только по event_id разрешает одно кресло на концерт."),
        ("Повтор одного кресла", [(1, "A1", 500), (1, "A1", 750)], "23505",
         "Повтор пары отклонён, даже если цена другая.", "Повторные строки с тем же event_id и seat_no должны конфликтовать."),
        ("Ссылка на отсутствующий концерт", [(99, "A1", 500)], "23503",
         "Внешний ключ отклонил ссылку на концерт 99.", "База приняла место на концерт 99, которого нет в events."),
        ("Бесплатное место", [(1, "B1", 0)], None,
         "Нулевая цена допустима.", "Нулевая цена обозначает бесплатное место. Сравни условия > 0 и >= 0."),
        ("Отрицательная цена", [(1, "B1", -1)], "23514",
         "CHECK отклонил цену −1.", "База приняла отрицательную цену. Добавь ограничение для price_cents."),
        ("Цена пропущена", [(1, "B1", None)], "23502",
         "NOT NULL потребовал указать цену.", "CHECK допускает неизвестный результат сравнения. Проверь обязательность поля."),
    ]
    checks = []
    with psycopg.connect(host="/pg-run", dbname="workshop", user="tf_builder", connect_timeout=3,
                         options="-c statement_timeout=1500 -c lock_timeout=1000") as conn:
        with conn.transaction(force_rollback=True):
            conn.execute("CREATE TEMP TABLE events (id integer PRIMARY KEY)")
            conn.execute("INSERT INTO events VALUES (1), (2)")
            conn.execute(ddl)
            for name, rows, expected, success, hint in examples:
                actual = try_insert(conn, rows)
                ok = actual == expected
                observation = f"PostgreSQL отклонил вставку (SQLSTATE {actual})." if actual else "PostgreSQL принял вставку."
                checks.append({"name": name, "passed": ok, "detail": success if ok else f"{observation} {hint}"})
    count = sum(item["passed"] for item in checks)
    return {"passed": count == len(checks), "score": round(100 * count / len(checks)),
            "summary": f"Схема выдержала {count} из {len(checks)} проверок вставкой.", "checks": checks}
