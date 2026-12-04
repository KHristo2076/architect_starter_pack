"""Read-only queries on separate PostgreSQL fixtures and a controlled two-connection experiment."""
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, time as wall_time
from decimal import Decimal
import json
import math
import time
import uuid

import psycopg
from pglast import ast, parse_sql, parser, scan


FIXTURES = (("tf_demo", "Пример из урока"), ("tf_evening", "Другой концертный вечер"),
            ("tf_quiet", "День без оплат"))
JANUARY_FIXTURES = (("tf_jan_demo", "Январский пример"), ("tf_jan_shift", "Другая январская афиша"),
                    ("tf_jan_edge", "Границы января"))
PREVIEW_ROLES = {role for role, _ in FIXTURES + JANUARY_FIXTURES}
TABLES = {"events", "seats", "bookings", "payments", "price_migration"}
NODES = set("""
    SelectStmt ResTarget RangeVar RangeSubselect JoinExpr Alias ColumnRef A_Star A_Const A_Expr
    Integer Float String Boolean BoolExpr SortBy FuncCall TypeCast TypeName CommonTableExpr WithClause
    WindowDef CoalesceExpr CaseExpr CaseWhen NullTest BooleanTest SubLink MinMaxExpr GroupingSet
    GroupingFunc RowExpr ExplainStmt DefElem SQLValueFunction
""".split())
FUNCTIONS = set("""
    abs avg ceil ceiling char_length character_length count cume_dist date_part date_trunc dense_rank
    extract first_value floor lag last_value lead length lower ltrim max min mod nth_value ntile
    nullif percent_rank rank round row_number rtrim sign substring sum trim trunc upper bool_and bool_or
    btrim
""".split())
TYPES = set("bool bpchar varchar text int2 int4 int8 numeric float4 float8 date time timestamp timestamptz interval".split())
OPERATORS = set("= <> < <= > >= + - * / % ~~ ~~* !~~ !~~*".split())
EXPLAIN_OPTIONS = {"analyze", "buffers", "costs", "timing", "summary", "verbose"}
MAX_ROWS = 80
MAX_SQL = 8192
MAX_BYTES = 24000
NUMERIC_OIDS = {20, 21, 23, 26, 700, 701, 1700}
TEXT_OIDS = {19, 25, 1042, 1043}
BOUNDARY_HINTS = {
    "pg-catalog-filter": ("У двух кресел совпадает цена. Какое должно идти первым?",
                          "При пустой выборке база всё равно возвращает имена столбцов."),
    "pg-empty-hall-left-join": ("Разные события могут иметь одинаковые названия.",
                                "Строку события без мест нужно сохранить с NULL в столбце кресла."),
    "pg-cash-revenue": ("Считай фактически внесённые платежи, включая частичную оплату брони.",
                        "У события без платежей счётчик и сумма должны быть нулевыми."),
    "pg-payment-window": ("У платежей одной брони может совпасть время, а номер не всегда растёт вместе с ним.",
                          "Если платежей нет, в ленте нет строк."),
    "pg-migration-audit": ("Проверь дробные рубли, нулевую цену, NULL и порядок идентификаторов.",
                           "В наборе могут совпасть все старые и новые цены."),
    "sql-january-revenue": ("Платёж ровно в полночь 1 февраля принадлежит февралю, а не январю.",
                            "Платёж ровно в полночь 1 января входит в январский отчёт."),
    "sql-double-count": ("Два платежа одинакового размера — две строки. Отбор уникальных сумм теряет одну.",
                         "У концерта без мест и без платежей оба числа нулевые."),
}


def preview_role(role):
    return role if role in PREVIEW_ROLES else FIXTURES[0][0]


def lesson_fixtures(lesson):
    return [tuple(pair) for pair in lesson.get("fixtures", FIXTURES)]


class QueryProblem(ValueError):
    """The submitted query cannot be run as a classroom SELECT."""


def connect(role):
    return psycopg.connect(host="/pg-run", dbname="workshop", user=role, connect_timeout=3,
                           options="-c statement_timeout=1500 -c lock_timeout=1000 -c TimeZone=UTC",
                           autocommit=True)


def validate(code):
    if not isinstance(code, str) or not code.strip() or len(code.encode(errors="replace")) > MAX_SQL:
        raise QueryProblem("Введи один SQL-запрос объёмом до 8 КиБ.")
    try:
        code.encode("utf-8")
        if "\x00" in code:
            raise QueryProblem("Удали нулевой байт из запроса.")
        queries = parse_sql(code)
        first = next((token.name for token in scan(code) if token.name not in {"SQL_COMMENT", "C_COMMENT"}), "")
    except UnicodeError as error:
        raise QueryProblem("Для запроса нужен корректный текст UTF-8.") from error
    except parser.ParseError as error:
        raise QueryProblem("PostgreSQL не разобрал синтаксис. " + str(error)[:250]) from error
    if first not in {"SELECT", "WITH", "EXPLAIN"} or len(queries) != 1 or not isinstance(queries[0].stmt, (ast.SelectStmt, ast.ExplainStmt)):
        raise QueryProblem("Отправь один SELECT, WITH … SELECT или EXPLAIN SELECT.")
    visits = 0

    def walk(node, scope, depth=0):
        nonlocal visits
        if isinstance(node, (tuple, list)):
            for child in node:
                walk(child, scope, depth)
            return
        if not isinstance(node, ast.Node):
            return
        visits += 1
        if depth > 30 or visits > 900:
            raise QueryProblem("Запрос слишком сложный. Проверь каждую его часть отдельно.")
        kind = type(node).__name__
        if kind not in NODES:
            raise QueryProblem("В этой лаборатории доступны чтение учебных таблиц и построение плана.")
        if isinstance(node, ast.SelectStmt):
            if node.intoClause or node.lockingClause:
                raise QueryProblem("Запрос должен только читать данные, без INTO и блокировки строк.")
            if node.withClause:
                if node.withClause.recursive:
                    raise QueryProblem("Для этой задачи используй обычный CTE без рекурсии.")
                scope = set(scope)
                for cte in node.withClause.ctes:
                    if not isinstance(cte.ctequery, ast.SelectStmt):
                        raise QueryProblem("Каждый CTE должен содержать SELECT.")
                    walk(cte.ctequery, scope, depth + 1)
                    scope.add(cte.ctename)
        elif isinstance(node, ast.ExplainStmt):
            if not isinstance(node.query, ast.SelectStmt) or any(o.defname not in EXPLAIN_OPTIONS for o in node.options or ()):
                raise QueryProblem("Доступен текстовый EXPLAIN для SELECT, в том числе с ANALYZE и BUFFERS.")
        elif isinstance(node, ast.RangeVar):
            if node.catalogname or node.schemaname or node.relname not in TABLES | scope:
                raise QueryProblem("Укажи без префикса таблицу учебной схемы или имя своего CTE.")
        elif isinstance(node, (ast.FuncCall, ast.TypeName)):
            function = isinstance(node, ast.FuncCall)
            names = [s.sval for s in (node.funcname if function else node.names)]
            if names[:-1] not in ([], ["pg_catalog"]) or names[-1] not in (FUNCTIONS if function else TYPES):
                raise QueryProblem("Функция или тип вне учебного набора. Используй обычные агрегаты, окна и типы SQL.")
            if not function and (node.arrayBounds or any(not isinstance(m, ast.A_Const) or
                    not isinstance(m.val, ast.Integer) or not 0 <= m.val.ival <= 150 for m in node.typmods or ())):
                raise QueryProblem("Выбери простой тип или числовую точность до 150.")
        elif isinstance(node, ast.A_Expr):
            names = [s.sval for s in node.name or ()]
            between = node.kind.name in {"AEXPR_BETWEEN", "AEXPR_NOT_BETWEEN", "AEXPR_BETWEEN_SYM", "AEXPR_NOT_BETWEEN_SYM"}
            if names and not between and (len(names) != 1 or names[0] not in OPERATORS):
                raise QueryProblem("Этот оператор недоступен. Используй обычное сравнение или арифметику.")
        elif isinstance(node, ast.SortBy) and node.useOp:
            raise QueryProblem("Для сортировки используй ASC или DESC.")
        elif isinstance(node, ast.SQLValueFunction) and node.op.name not in {
            "SVFOP_CURRENT_DATE", "SVFOP_CURRENT_TIMESTAMP", "SVFOP_LOCALTIMESTAMP"
        }:
            raise QueryProblem("Служебные сведения сервера не входят в учебную базу.")
        for attr in node:
            if isinstance(node, ast.SelectStmt) and attr == "withClause":
                continue  # CTEs were checked above in their own lexical scopes.
            walk(getattr(node, attr), scope, depth + 1)

    walk(queries[0].stmt, set())
    return isinstance(queries[0].stmt, ast.ExplainStmt)


def json_cell(value):
    # Keep integers and decimals that exceed browser precision exact in the result grid.
    if isinstance(value, int) and abs(value) > 2**53 - 1:
        return str(value)
    if isinstance(value, Decimal):
        if not value.is_finite():
            return str(value)
        if value == value.to_integral_value():
            return int(value) if abs(value) <= 2**53 - 1 else str(value)
        number = float(value)
        if math.isfinite(number) and Decimal(str(number)) == value:
            return number
        return str(value)
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, (date, datetime, wall_time)):
        return value.isoformat()
    if value is None or isinstance(value, (int, float, str, bool)):
        return value
    return str(value)


def read_table(conn, code, explain=False):
    # A server-side cursor bounds rows sent to the web process. EXPLAIN requires a plain cursor.
    with conn.transaction():
        with (conn.cursor() if explain else conn.cursor(name="exercise_result")) as cursor:
            cursor.execute(code)
            rows = cursor.fetchmany(MAX_ROWS + 1)
            if len(rows) > MAX_ROWS:
                raise QueryProblem(f"Получилось больше {MAX_ROWS} строк. Для просмотра части таблицы добавь LIMIT.")
            columns = [field.name for field in cursor.description]
            types = [field.type_code for field in cursor.description]
    if len(columns) > 24 or sum(len(str(v).encode()) for row in rows for v in row) > MAX_BYTES:
        raise QueryProblem("Ответ велик. Оставь до 24 столбцов и 24 КБ данных.")
    return columns, types, rows


def failure(error, public):
    if isinstance(error, QueryProblem):
        return str(error)
    tips = {"42601": "Проверь синтаксис и порядок частей запроса.", "42703": "Столбец не найден. Проверь имя и псевдоним таблицы.",
            "42702": "Уточни таблицу перед именем столбца.", "42P01": "Таблица не найдена. Проверь написание имени.",
            "42803": "Проверь GROUP BY и использование агрегатных функций.", "42883": "Проверь типы аргументов и имя функции.",
            "22012": "В вычислении получилось деление на ноль.", "22003": "Значение выходит за границы выбранного типа.",
            "57014": "Запрос превысил 1,5 секунды. Проверь условия соединения и объём вычислений.",
            "42501": "Соединение с учебным набором имеет право только на чтение заданных таблиц."}
    message = tips.get(error.sqlstate, "PostgreSQL не смог выполнить запрос. Проверь выражения и типы полей.")
    if public and error.diag.message_primary:
        message += " " + str(error.diag.message_primary)[:240]
    return message


def display(table):
    columns, _, rows = table
    cells = [[json_cell(v) for v in row] for row in rows]
    lines = [" │ ".join(columns)]
    for row in cells:
        lines.append(" │ ".join("NULL" if v is None else str(v) for v in row))
    return {"columns": columns, "rows": cells, "output": "\n".join(lines)[:MAX_BYTES]}


def preview(code, role=FIXTURES[0][0]):
    try:
        explain = validate(code)
        with connect(preview_role(role)) as conn:
            table = read_table(conn, code, explain)
        return {"ok": True, "detail": f"PostgreSQL вернул строк: {len(table[2])}.", **display(table)}
    except (psycopg.OperationalError, psycopg.InterfaceError) as error:
        if not error.sqlstate or error.sqlstate.startswith(("08", "53", "57P")):
            raise
        return {"ok": False, "detail": failure(error, True), "columns": [], "rows": [], "output": ""}
    except (QueryProblem, psycopg.Error) as error:
        return {"ok": False, "detail": failure(error, True), "columns": [], "rows": [], "output": ""}


def type_family(oid):
    if oid in NUMERIC_OIDS:
        return "number"
    if oid in TEXT_OIDS:
        return "text"
    return oid


def compare(actual, expected, public, missing_hint=None):
    names, types, rows = actual
    wanted, expected_types, expected_rows = expected
    if names != wanted:
        return "Проверь имена и порядок столбцов. Требуются " + ", ".join(wanted) + "."
    if [type_family(t) for t in types] != [type_family(t) for t in expected_types]:
        return "Тип одного из столбцов отличается. Числа и текстовые записи чисел различаются."
    if len(rows) != len(expected_rows):
        if public:
            message = f"Ожидалось строк: {len(expected_rows)}. Получилось: {len(rows)}."
            expected_keys = [json_cell(row[0]) for row in expected_rows]
            present = {json_cell(row[0]) for row in rows}
            missing = [key for key in expected_keys if key not in present]
            if missing:
                message += " Не хватает: " + ", ".join(f"{wanted[0]} = {key}" for key in missing) + "."
                if missing_hint:
                    message += " " + missing_hint
            else:
                extra = [json_cell(row[0]) for row in rows if json_cell(row[0]) not in set(expected_keys)]
                if extra:
                    message += " Лишние: " + ", ".join(f"{wanted[0]} = {key}" for key in extra) + "."
            return message + " Проверь фильтр и соединения."
        return "Число строк отличается. Проверь фильтры, группировку и условие соединения."
    if rows != expected_rows:
        if public:
            for index, (received, required) in enumerate(zip(rows, expected_rows), start=1):
                if received != required:
                    want = json.dumps([json_cell(v) for v in required], ensure_ascii=False)[:180]
                    got = json.dumps([json_cell(v) for v in received], ensure_ascii=False)[:180]
                    return f"Строка {index}. Ожидалось {want}. Получилось {got}. Проверь значения и порядок."
        return "Значение или последовательность строк отличаются. Проверь арифметику, NULL и ключи сортировки."
    return ""


def assess(lesson, code):
    try:
        if validate(code):
            raise QueryProblem("Для оценки отправь результат SELECT. План запроса удобно посмотреть пробным запуском.")
    except QueryProblem as error:
        return {"passed": False, "score": 0, "summary": "Проверь текст запроса.",
                "checks": [{"name": "Запрос", "passed": False, "detail": str(error)}]}
    checks, output = [], ""
    for index, (role, title) in enumerate(lesson_fixtures(lesson)):
        with connect(role) as conn:
            reference = read_table(conn, lesson["solution"])
            try:
                actual = read_table(conn, code)
                if index == 0:
                    output = display(actual)["output"]
                detail = compare(actual, reference, public=index == 0,
                                 missing_hint=lesson.get("missingRowHint") if index == 0 else None)
                hints = BOUNDARY_HINTS.get(lesson["id"])
                if detail and index and hints:
                    detail += " " + hints[index - 1]
            except (QueryProblem, psycopg.Error) as error:
                if isinstance(error, psycopg.OperationalError) and (not error.sqlstate or error.sqlstate.startswith(("08", "53", "57P"))):
                    raise
                detail = failure(error, index == 0)
        checks.append({"name": title, "passed": not detail,
                       "detail": detail or "Имена столбцов, значения и порядок строк верны."})
    good = sum(c["passed"] for c in checks)
    return {"passed": good == len(checks), "score": round(100 * good / len(checks)),
            "checks": checks, "summary": f"Пройдено наборов данных: {good} из {len(checks)}.", "output": output}


def race():
    key = uuid.uuid4()
    update = "UPDATE experiment.seats SET holder=%s WHERE run_id=%s AND holder IS NULL RETURNING holder"
    with connect("tf_race") as a, connect("tf_race") as b, ThreadPoolExecutor(max_workers=1) as pool:
        a.execute("DELETE FROM experiment.seats WHERE created_at < now() - interval '1 hour'")
        a.execute("INSERT INTO experiment.seats (run_id) VALUES (%s)", (key,))
        try:
            with a.transaction():
                first = a.execute(update, ("Аня", key)).fetchall()
                pending = pool.submit(lambda: b.execute(update, ("Миша", key)).fetchall())
                deadline = time.monotonic() + 0.65
                while not a.execute("SELECT %s = ANY(pg_blocking_pids(%s))",
                                    (a.info.backend_pid, b.info.backend_pid)).fetchone()[0]:
                    if time.monotonic() >= deadline:
                        raise psycopg.OperationalError("Could not observe the row lock")
                    time.sleep(0.01)
            second = pending.result(timeout=3)
            winner = a.execute("SELECT holder FROM experiment.seats WHERE run_id=%s", (key,)).fetchone()[0]
        finally:
            a.execute("DELETE FROM experiment.seats WHERE run_id=%s", (key,))
    return {"ok": True, "detail": "Два соединения PostgreSQL выполнили условный UPDATE при Read Committed.",
            "winner": winner, "attempts": [{"client": "Аня", "affected": len(first)}, {"client": "Миша", "affected": len(second)}],
            "steps": ["Аня изменила свободную строку в открытой транзакции.",
                      "PostgreSQL показал, что соединение Миши ждёт завершения транзакции Ани.",
                      "Аня выполнила COMMIT. Миша повторно проверил условие holder IS NULL.",
                      f"У Миши изменено строк: {len(second)}. Сохранённый владелец: {winner}."]}
