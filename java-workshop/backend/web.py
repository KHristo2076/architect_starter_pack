"""Local single-learner course API, durable progress and static site."""
from contextlib import contextmanager
import json
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sqlite3
import threading
import traceback
from urllib.parse import unquote, urlsplit
import http_lab
import postgres_lab
import psycopg
from http_exercises import check_http_exercise
from pg_schema import grade_pg_schema

APP_DIR = Path(__file__).resolve().parent
DATABASE = "/data/progress.sqlite3"
RUNNER = "/ipc/grader.sock"
JAVA_SLOTS = threading.BoundedSemaphore(1)
PG_SLOTS = threading.BoundedSemaphore(3)
PRIVATE_FIELDS = {"tests", "answer", "explanation", "feedback", "solution", "mutants"}
MAX_TEXT = 48_000
MAX_BODY = 350_000
DOSSIER_SECTIONS = {"context", "alternatives", "design", "evidence", "rollout", "review"}


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


@contextmanager
def pg_slot():
    if not PG_SLOTS.acquire(blocking=False):
        raise ApiError(429, "Все соединения учебной базы заняты. Повтори через несколько секунд.")
    try:
        yield
    except (psycopg.OperationalError, psycopg.InterfaceError, TimeoutError) as error:
        raise ApiError(503, "Учебная база PostgreSQL временно недоступна. Повтори запуск.") from error
    finally:
        PG_SLOTS.release()


@contextmanager
def database():
    connection = sqlite3.connect(DATABASE, timeout=5)
    try:
        connection.row_factory = sqlite3.Row
        with connection:
            yield connection
    finally:
        connection.close()


def load_blocks():
    return [json.loads(file.read_text(encoding="utf-8")) for file in sorted((APP_DIR / "content").glob("*.json"))]


def course():
    return {"blocks": [{**block, "lessons": [{k: v for k, v in lesson.items() if k not in PRIVATE_FIELDS}
                                              for lesson in block["lessons"]]} for block in load_blocks()]}


def find_lesson(lesson_id):
    for block in load_blocks():
        for lesson in block["lessons"]:
            if lesson["id"] == lesson_id:
                return lesson
    raise ApiError(404, "Такого урока нет в курсе.")


def progress():
    with database() as conn:
        rows = conn.execute("SELECT id, draft, passed, score, attempts, feedback FROM lessons").fetchall()
    return {"lessons": {row["id"]: {"draft": row["draft"], "passed": bool(row["passed"]),
                                   "score": row["score"], "attempts": row["attempts"],
                                   "feedback": json.loads(row["feedback"]) if row["feedback"] else None}
                        for row in rows}}


def save_draft(lesson_id, draft):
    if not isinstance(draft, str) or len(draft) > MAX_TEXT:
        raise ApiError(400, "Черновик должен быть текстом длиной до 48 000 символов.")
    with database() as conn:
        conn.execute("""INSERT INTO lessons (id, draft) VALUES (?, ?)
                        ON CONFLICT(id) DO UPDATE SET draft = excluded.draft""", (lesson_id, draft))


def dossier():
    with database() as conn:
        return dict(conn.execute("SELECT section, body FROM masters_dossier").fetchall())


def save_dossier(changes):
    if not changes or any(key not in DOSSIER_SECTIONS or not isinstance(text, str) or len(text) > 4000
                          for key, text in changes.items()):
        raise ApiError(400, "В разделе досье можно сохранить до 4000 символов.")
    with database() as conn:
        conn.executemany("""INSERT INTO masters_dossier (section, body) VALUES (?, ?)
                            ON CONFLICT(section) DO UPDATE SET body = excluded.body""", changes.items())


def save_result(lesson_id, result):
    with database() as conn:
        conn.execute("""INSERT INTO lessons (id, passed, score, attempts, feedback) VALUES (?, ?, ?, 1, ?)
                        ON CONFLICT(id) DO UPDATE SET passed = MAX(passed, excluded.passed),
                          score = MAX(score, excluded.score), attempts = attempts + 1,
                          feedback = excluded.feedback""",
                     (lesson_id, int(result["passed"]), result["score"], json.dumps(result, ensure_ascii=False)))


def check_cases(lesson, draft):
    try:
        selected = json.loads(draft)
    except (ValueError, RecursionError):
        selected = {}
    if not isinstance(selected, dict):
        selected = {}
    checks = []
    answers, reasons = lesson["answer"], lesson["feedback"]
    if lesson.get("adr"):
        strategy = selected.get("decision")
        if type(strategy) is not int or not 0 <= strategy < len(answers):
            return {"passed": False, "score": 0, "checks": [],
                    "summary": "Выбери вариант решения, чтобы проверить аргументы относительно него."}
        answers, reasons = answers[strategy], reasons[strategy]
    for case, expected, reason in zip(lesson["cases"], answers, reasons, strict=True):
        choice = selected.get(case["id"])
        ok = type(choice) is int and choice == expected
        checks.append({"name": case["label"], "passed": ok, "detail": reason})
    count = sum(item["passed"] for item in checks)
    return {"passed": count == len(checks), "score": round(100 * count / len(checks)),
            "checks": checks, "summary": f"Верных прогнозов: {count} из {len(checks)}."}


def check_choice(lesson, choice):
    if type(choice) is not int or choice < 0 or choice >= len(lesson["options"]):
        raise ApiError(400, "Сначала выбери один из вариантов.")
    ok = choice == lesson["answer"]
    tips = lesson.get("feedback") or []
    detail = lesson["explanation"] if ok or len(tips) <= choice else tips[choice]
    return {"passed": ok, "score": 100 if ok else 0,
            "summary": "Решение принято." if ok else "Попробуй ещё раз.",
            "checks": [{"name": "Разбор ответа", "passed": ok, "detail": detail}]}


def request_runner(payload, timeout):
    request = json.dumps(payload, ensure_ascii=False)
    try:
        with socket.socket(socket.AF_UNIX) as channel:
            channel.settimeout(timeout)
            channel.connect(RUNNER)
            channel.sendall(request.encode() + b"\n")
            with channel.makefile("rb") as stream:
                response = json.loads(stream.readline(2 * 1024 * 1024))
        if "error" in response:
            raise OSError("runner failed")
        return response
    except (OSError, ValueError) as error:
        raise ApiError(503, "Исполнитель Java временно недоступен. Черновик сохранён, повтори проверку.") from error


def run_java(code, tests):
    return request_runner({"code": code, "inputs": [test.get("input", "") for test in tests]},
                          15 + len(tests) * 4)


def failure(run, compile_stage=False):
    if run["status"] == "timeout":
        return ("Компиляция заняла слишком много времени." if compile_stage else
                "Программа не завершилась за 2,5 секунды. Проверь условие выхода из цикла и чтение ввода.")
    if run["status"] == "overflow":
        return "Вывод превысил 16 КБ. Проверь, сколько раз выполняется печать."
    log = run["stderr"] + run["stdout"]
    messages = [
        ("';' expected", "Пропущена точка с запятой. Проверь конец отмеченной и предыдущей строки."),
        ("cannot find symbol", "Компилятор не узнал имя. Сверь регистр букв, объявление переменной и нужный import."),
        ("reached end of file while parsing", "Компилятор дошёл до конца файла раньше времени. Проверь парные фигурные скобки."),
        ("unclosed string literal", "Строка не закрыта. Проверь пару двойных кавычек."),
        ("incompatible types", "Типы значений не совпадают. Сравни тип переменной и выражение справа от знака равенства."),
        ("should be declared in a file named", "Тренажёр компилирует Main.java. Назови публичный класс Main."),
        ("Main method not found", "JVM не нашла точку запуска. Проверь объявление public static void main(String[] args)."),
        ("Could not find or load main class", "JVM ищет класс Main. Проверь имя класса и убери строку package."),
        ("NoSuchElementException", "Программа попыталась прочитать больше значений, чем поступило на вход."),
        ("InputMismatchException", "Тип читаемого значения не совпадает с форматом входных данных."),
        ("NumberFormatException", "Строку не удалось превратить в число. Проверь, какой текст пришёл на вход."),
        ("IndexOutOfBoundsException", "Индекс вышел за пределы. Первый элемент имеет индекс 0, последний — длина минус один."),
        ("ArithmeticException: / by zero", "Получилось деление на ноль. Проверь значение делителя."),
        ("NullPointerException", "Программа обратилась к объекту через пустую ссылку null."),
        ("OutOfMemory", "Программа исчерпала память. Проверь размеры коллекций и границы циклов."),
        ("StackOverflowError", "Закончился стек вызовов. Проверь, когда прекращается рекурсия."),
    ]
    return next((message for token, message in messages if token in log),
                "Компилятор указал строку и место ошибки." if compile_stage else "Программа завершилась с ошибкой. Посмотри сообщение JVM.")


def display(text, limit=500):
    return text if len(text) <= limit else text[:limit] + "…"


def run_example(code, value):
    if not isinstance(value, str) or len(value) > 16000:
        raise ApiError(400, "Входные данные должны быть текстом длиной до 16 000 символов.")
    response = run_java(code, [{"input": value}])
    compiled = response["compile"]
    if compiled["status"] != "ok":
        return {"ok": False, "detail": failure(compiled, True),
                "output": display(compiled["stderr"] + compiled["stdout"], 4000)}
    executed = response["runs"][0]
    ok = executed["status"] == "ok"
    return {"ok": ok, "detail": "Программа завершилась." if ok else failure(executed),
            "output": display(executed["stdout"] + executed["stderr"], 12000)}


def check_java(lesson, code):
    tests = lesson["tests"]
    response = run_java(code, tests)
    compiler = response["compile"]
    if compiler["status"] != "ok":
        return {"passed": False, "score": 0, "summary": "Java не смогла собрать программу.",
                "checks": [{"name": "Компиляция", "passed": False, "detail": failure(compiler, True)}],
                "output": display(compiler["stderr"] + compiler["stdout"], 4000)}
    checks = []
    output = ""
    for test, run in zip(tests, response["runs"], strict=True):
        actual = run["stdout"].replace("\r\n", "\n").rstrip("\n")
        expected = test["expected"].replace("\r\n", "\n").rstrip("\n")
        ok = run["status"] == "ok" and actual == expected
        if run["status"] != "ok":
            detail = failure(run)
            if not output:
                output = display(run["stderr"] + run["stdout"], 4000)
        elif not ok:
            detail = test["feedback"]
        else:
            detail = "Результат совпал с ожидаемым."
        if test.get("input"):
            detail += "\nВвод: " + display(test["input"].rstrip("\n"))
        if run["status"] == "ok":
            detail += "\nОжидалось: " + (display(expected) or "(пусто)")
            if not ok:
                detail += "\nПолучено: " + (display(actual) or "(вывод пуст)")
        checks.append({"name": test["name"], "passed": ok, "detail": detail})
    count = sum(item["passed"] for item in checks)
    return {"passed": count == len(tests), "score": round(100 * count / len(tests)),
            "summary": f"Пройдено проверок: {count} из {len(tests)}.", "checks": checks,
            "output": output or display(response["runs"][0]["stdout"], 4000)}


def describe_suite(baseline):
    state = baseline["state"]
    if state == "compile":
        compiled = baseline["compiler"]
        log = compiled["stderr"] + compiled["stdout"]
        detail = ("Публичный класс тестов должен называться TicketOfficeTest."
                  if "should be declared in a file named" in log else failure(compiled, True))
        return detail, display(log, 4000)
    if "passedTests" in baseline:
        counts = (f"JUnit Jupiter: успешно {baseline['passedTests']}, упало {baseline['failedTests']}, "
                  f"пропущено {baseline['skipped']}, прервано {baseline['aborted']}.")
    else:
        counts = ""
    messages = {
        "pass": "Все тесты прошли на исходной кассе.",
        "empty": "JUnit не выполнил ни одного теста. Добавь метод с аннотацией @Test в TicketOfficeTest.",
        "failure": "Проверка упала на правильной реализации. Сверь ожидание с контрактом TicketOffice.",
        "incomplete": "Нужен завершённый набор тестов. Проверь отключённые тесты, условия, настройку и завершение JVM.",
        "overflow": "Вывод тестов превысил 16 КБ. Уменьши объём печати.",
        "timeout": "Набор не завершился за 4 секунды. Проверь циклы и ожидания.",
        "error": "JUnit не смог успешно завершить запуск. Проверь сообщения и код тестов.",
    }
    return messages[state], "\n".join(filter(None, [counts, baseline.get("output")]))


def evaluate_junit(lesson, code, check):
    mutants = lesson["mutants"] if check else []
    if check and not mutants:
        raise ApiError(503, "Для этого задания ещё не заданы проверочные изменения кассы.")
    response = request_runner({"mode": "junit", "code": code, "subject": lesson["subject"], "springMvc": lesson.get("springMvc", False),
                               "mutants": [m["source"] for m in mutants]}, 15 + 13 * (1 + len(mutants)))
    baseline = response["baseline"]
    ok = baseline["state"] == "pass"
    detail, output = describe_suite(baseline)
    if not check:
        return {"ok": ok, "detail": detail, "output": output}
    checks = [{"name": "Тесты на исходной реализации", "passed": ok, "detail": detail}]
    if not ok:
        return {"passed": False, "score": 0, "summary": "Проверка остановилась на исходной реализации.",
                "checks": checks, "output": output}
    for mutant, verdict in zip(mutants, response["variants"], strict=True):
        caught = verdict == "failure"
        if caught:
            detail = "Тест обнаружил изменение поведения."
        elif verdict == "pass":
            detail = mutant["feedback"]
        else:
            detail = "Проверка прервалась без подтверждённого падения теста по поведению кассы."
        checks.append({"name": mutant["name"], "passed": caught, "detail": detail})
    detected = sum(c["passed"] for c in checks[1:])
    return {"passed": detected == len(mutants), "score": round(100 * detected / len(mutants)),
            "summary": f"Обнаружено изменений: {detected} из {len(mutants)}.",
            "checks": checks, "output": output}


class Handler(BaseHTTPRequestHandler):
    def send(self, status, body, mime, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        for key, value in (headers or {}).items():
            self.send_header(key, value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, data, status=200, headers=None):
        self.send(status, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8", headers)

    def read_json(self):
        if self.headers.get_content_type() != "application/json":
            raise ApiError(415, "Ожидается запрос в формате JSON.")
        origin = self.headers.get("Origin")
        if origin is not None and origin != "http://" + self.headers["Host"]:
            raise ApiError(403, "Этот запрос должен поступить из открытого учебного сайта.")
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ApiError(400, "Неверная длина запроса.")
        if length <= 0 or length > MAX_BODY:
            raise ApiError(413, "Слишком большой или пустой запрос.")
        try:
            value = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeDecodeError):
            raise ApiError(400, "Не удалось прочитать JSON.")
        if not isinstance(value, dict):
            raise ApiError(400, "Ожидается объект JSON.")
        return value

    def serve(self):
        host = urlsplit("//" + self.headers.get("Host", "")).hostname
        if host not in {"127.0.0.1", "localhost", "::1"}:
            raise ApiError(403, "Открой сайт по локальному адресу.")
        path = urlsplit(self.path).path
        if path.startswith(http_lab.BASE + "/"):
            return http_lab.handle(self, path)
        if path == "/api/masters/dossier":
            if self.command in {"GET", "HEAD"}:
                return self.json(dossier())
            if self.command == "PUT":
                save_dossier(self.read_json())
                return self.json({"saved": True})
        if self.command in {"GET", "HEAD"}:
            if path == "/health":
                return self.json({"status": "ok"})
            if path == "/api/course":
                return self.json(course())
            if path == "/api/progress":
                return self.json(progress())
            static = APP_DIR / "static"
            target = (static / (unquote(path).lstrip("/") or "index.html")).resolve()
            if not target.is_relative_to(static) or not target.is_file():
                raise ApiError(404, "Страница не найдена.")
            return self.send(200, target.read_bytes(), mimetypes.guess_type(target)[0] or "application/octet-stream")

        if self.command == "POST" and path in {"/api/sql/preview", "/api/sql/race"}:
            data = self.read_json()
            with pg_slot():
                if path == "/api/sql/preview":
                    return self.json(postgres_lab.preview(data.get("code")))
                if data:
                    raise ApiError(400, "Для фиксированного опыта передай пустой объект {}.")
                return self.json(postgres_lab.race())
        if (self.command, path) not in {("PUT", "/api/draft"), ("POST", "/api/check"), ("POST", "/api/run")}:
            raise ApiError(404, "Адрес не найден.")
        data = self.read_json()
        lesson = find_lesson(data.get("lessonId"))
        if path == "/api/draft":
            save_draft(lesson["id"], data.get("draft"))
            return self.json({"saved": True})
        if path == "/api/run" and lesson["kind"] not in {"java", "junit", "sql"}:
            raise ApiError(400, "Свободный запуск доступен для Java, JUnit и запросов SQL.")
        if lesson["kind"] in {"java", "junit"}:
            code = data.get("code")
            save_draft(lesson["id"], code)
            if not JAVA_SLOTS.acquire(blocking=False):
                raise ApiError(429, "Исполнитель уже проверяет решение. Повтори отправку через несколько секунд.")
            try:
                if lesson["kind"] == "junit":
                    result = evaluate_junit(lesson, code, check=path == "/api/check")
                    if path == "/api/run":
                        return self.json(result)
                elif path == "/api/run":
                    return self.json(run_example(code, data.get("input", "")))
                else:
                    result = check_java(lesson, code)
            finally:
                JAVA_SLOTS.release()
        elif lesson["kind"] in {"openapi", "sequence", "cases"}:
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            result = (check_cases(lesson, draft) if lesson["kind"] == "cases" else check_http_exercise(lesson, draft))
        elif lesson["kind"] in {"sql", "pgddl"}:
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            with pg_slot():
                if path == "/api/run":
                    return self.json(postgres_lab.preview(draft))
                result = (grade_pg_schema(lesson, draft) if lesson["kind"] == "pgddl"
                          else postgres_lab.assess(lesson, draft))
        else:
            result = check_choice(lesson, data.get("choice"))
            save_draft(lesson["id"], str(data["choice"]))
        save_result(lesson["id"], result)
        self.json(result)

    def dispatch(self):
        try:
            self.serve()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except ApiError as error:
            self.json({"error": str(error)}, error.status)
        except Exception:
            traceback.print_exc()
            self.json({"error": "Проверка временно недоступна. Попробуй ещё раз."}, 500)

    do_GET = do_HEAD = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = dispatch


if __name__ == "__main__":
    http_lab.initialize()
    with database() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("CREATE TABLE IF NOT EXISTS masters_dossier (section TEXT PRIMARY KEY, body TEXT NOT NULL)")
        conn.execute("""CREATE TABLE IF NOT EXISTS lessons (
            id TEXT PRIMARY KEY, draft TEXT NOT NULL DEFAULT '', passed INTEGER NOT NULL DEFAULT 0,
            score INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, feedback TEXT)""")
    ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
