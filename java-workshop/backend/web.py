"""Local single-learner course API, durable progress and static site."""
from contextlib import contextmanager
import json
import mimetypes
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import socket
import sqlite3
import threading
import traceback
from urllib.parse import unquote, urlsplit
import ai_course
import http_lab
import timing_lab
import postgres_lab
import proto_lab
import k6_lab
import psycopg
from http_exercises import check_http_exercise
from pg_schema import grade_pg_schema

BACKEND_DIR = Path(__file__).resolve().parent
APP_DIR = BACKEND_DIR.parent if (BACKEND_DIR.parent / "content").is_dir() else BACKEND_DIR
DATABASE = os.environ.get("WORKSHOP_DATABASE", "/data/progress.sqlite3")
RUNNER = "/ipc/grader.sock"
JAVA_SLOTS = threading.BoundedSemaphore(1)
PG_SLOTS = threading.BoundedSemaphore(3)
PRIVATE_FIELDS = {"tests", "answer", "explanation", "feedback", "solution", "mutants", "fixtures", "missingRowHint", "require", "expect", "operations", "arrivalModel"}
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


def subject_blocks(subject):
    return [json.loads(path.read_text(encoding="utf-8"))
            for path in sorted((APP_DIR / "content/ai" / subject).glob("*.json"))]


AI_SUBJECT_DIRS = {"ai-math": "math", "ai-data-ml": "ml", "neural-networks": "nn", "nlp-transformers": "nlp", "llm-training": "llm", "vision-generative": "cv", "multimodal-audio": "mm", "llm-rag": "rag"}


def course(course_id="java"):
    if course_id in AI_SUBJECT_DIRS:
        blocks = subject_blocks(AI_SUBJECT_DIRS[course_id])
    elif course_id == "ai":
        blocks = ai_course.blocks(APP_DIR)
    else:
        blocks = [block for block in load_blocks() if block.get("course", "java") == course_id]
    return {"blocks": [{**block, "lessons": [{**{k: v for k, v in lesson.items() if k not in PRIVATE_FIELDS},
                                              "course": course_id}
                                             for lesson in block["lessons"]]} for block in blocks]}


def find_lesson(lesson_id):
    prefix = lesson_id.partition("-")[0] if isinstance(lesson_id, str) else None
    if prefix in AI_SUBJECT_DIRS.values():
        blocks = subject_blocks(prefix)
    elif isinstance(lesson_id, str) and lesson_id.startswith("ai-m"):
        blocks = ai_course.blocks(APP_DIR)
    else:
        blocks = load_blocks()
    for block in blocks:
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


def check_lab(lesson, draft):
    """Record evidence-based self assessment without pretending to run an external lab."""
    try:
        value = json.loads(draft)
    except (ValueError, RecursionError):
        value = {}
    if not isinstance(value, dict):
        value = {}
    evidence = value.get("evidence") if isinstance(value.get("evidence"), str) else ""
    reflection = value.get("reflection") if isinstance(value.get("reflection"), str) else ""
    selected = value.get("checks") if isinstance(value.get("checks"), list) else []
    criteria = lesson.get("labCriteria", [])
    checks = []
    for index, criterion in enumerate(criteria):
        ok = index in selected
        checks.append({"name": criterion, "passed": ok,
                       "detail": "Критерий подтверждён в самопроверке." if ok else
                                 "Выполни критерий и отметь его после получения доказательства."})
    evidence_ok = len(evidence.strip()) >= 80
    reflection_ok = len(reflection.strip()) >= 40
    checks.extend([
        {"name": "Ссылка на commit или подробный протокол результата", "passed": evidence_ok,
         "detail": "Приложи воспроизводимое доказательство длиной не менее 80 символов; удали секреты." if not evidence_ok else
                   "Доказательство сохранено. Платформа не выполняет внешний стенд автоматически."},
        {"name": "Причина, сбой или граница решения", "passed": reflection_ok,
         "detail": "Опиши не менее чем в 40 символах причину сбоя или предел полученного вывода." if not reflection_ok else
                   "Рефлексия сохранена для рецензии."},
    ])
    passed_count = sum(item["passed"] for item in checks)
    return {"passed": passed_count == len(checks), "score": round(100 * passed_count / max(1, len(checks))),
            "checks": checks,
            "summary": ("Самопроверка заполнена. Доказательства готовы к рецензии; внешний стенд автоматически не проверялся."
                        if passed_count == len(checks) else
                        f"Подтверждено пунктов: {passed_count} из {len(checks)}. Это чек-лист доказательств, а не запуск внешней лаборатории.")}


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
        raise ApiError(503, "Исполнитель кода временно недоступен. Черновик сохранён, повтори проверку.") from error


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
    return compare_runs(tests, response["runs"])


def evaluate_python(lesson, code, check, value):
    if not isinstance(value, str) or len(value) > 16000:
        raise ApiError(400, "Ввод должен быть текстом длиной до 16 000 символов.")
    project = lesson["id"] == "ai-m14-code"
    tests = lesson["tests"] if check else []
    values = [case["input"] for case in tests] if check else [value]
    if project and not check and value.strip() not in {"", "events.csv", "events.jsonl"}:
        raise ApiError(400, "Выбери файл events.csv или events.jsonl.")
    response = request_runner({"mode": "python", "code": code, "inputs": values,
                               "project": project, "check": check}, 15 + 3 * len(values))
    runs = response["runs"]
    run = runs[0]
    output = display(run["stdout"] + run["stderr"], 12000)
    ok = run["status"] == "ok"
    if not check:
        return {"ok": ok, "detail": "Программа завершилась." if ok else python_error(run), "output": output}
    if project:
        return {"passed": ok, "score": 100 if ok else 0, "summary": "Приёмка пройдена." if ok else "Проверь отчёт ниже.",
                "output": output, "checks": [{"name": "Приёмка Workbench", "passed": ok,
                                              "detail": "Проверены оба формата и граничные случаи." if ok else python_error(run)}]}
    return compare_runs(tests, runs, python_error)


def python_error(run):
    return {"timeout": "Время выполнения истекло.", "overflow": "Вывод превысил 16 КБ."}.get(
        run["status"], "Python завершился с ошибкой. Подробности приведены в выводе.")


def workspace_run(data):
    mode = data.get("mode")
    if mode == "notebook":
        cells = data.get("cells")
        if (not isinstance(cells, list) or not 1 <= len(cells) <= 20
                or any(not isinstance(cell, str) for cell in cells)
                or sum(map(len, cells)) > MAX_TEXT):
            raise ApiError(400, "В ноутбуке поддерживается до 20 ячеек и до 48 000 символов кода.")
        payload = {"mode": mode, "cells": cells}
    elif mode == "terminal":
        files, script, cwd = data.get("files"), data.get("script"), data.get("cwd")
        args, stdin = data.get("args", []), data.get("stdin", "")
        if (not isinstance(files, dict) or len(files) > 30
                or any(not workspace_path(name) or not isinstance(value, str) for name, value in files.items())
                or sum(map(len, files.values())) > MAX_TEXT
                or not workspace_path(script) or script not in files or not script.endswith(".py")
                or (cwd != "" and not workspace_path(cwd))
                or not isinstance(args, list) or len(args) > 12
                or any(not isinstance(arg, str) or len(arg) > 240 or "\x00" in arg for arg in args)
                or not isinstance(stdin, str) or len(stdin) > 16000):
            raise ApiError(400, "Проверь файл .py, путь и размеры файлов, аргументов и ввода.")
        for path in [*files, cwd]:
            parts = path.split("/")
            if any("/".join(parts[:i]) in files for i in range(1, len(parts))):
                raise ApiError(400, "Один из путей использует файл как папку.")
        if cwd in files:
            raise ApiError(400, "Текущий путь должен быть папкой.")
        payload = {"mode": mode, "files": files, "script": script, "cwd": cwd, "args": args, "stdin": stdin}
    else:
        raise ApiError(400, "Выбери ноутбук или терминал.")
    if not JAVA_SLOTS.acquire(blocking=False):
        raise ApiError(429, "Исполнитель занят. Повтори запуск через несколько секунд.")
    try:
        run = request_runner(payload, 12)
    finally:
        JAVA_SLOTS.release()
    ok = run["status"] == "ok"
    return {"ok": ok, "detail": "Готово." if ok else python_error(run),
            "stdout": run["stdout"], "stderr": run["stderr"], "exitCode": run["returncode"]}


def workspace_path(path):
    return isinstance(path, str) and len(path) <= 180 and re.fullmatch(
        r"[A-Za-z0-9_][A-Za-z0-9_.-]*(?:/[A-Za-z0-9_][A-Za-z0-9_.-]*)*", path
    ) is not None


def compare_runs(tests, runs, diagnose=failure):
    checks = []
    output = ""
    for test, run in zip(tests, runs, strict=True):
        actual = run["stdout"].replace("\r\n", "\n").rstrip("\n")
        expected = test["expected"].replace("\r\n", "\n").rstrip("\n")
        ok = run["status"] == "ok" and actual == expected
        if run["status"] != "ok":
            detail = diagnose(run)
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
            "output": output or display(runs[0]["stdout"], 4000)}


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
        if self.command in {"GET", "HEAD"} and path == timing_lab.BASE + "/scenarios":
            return self.json({"version": timing_lab.VERSION, "scenarios": [
                {"id": key, "title": item["title"], "story": item["story"], "base": item["base"]}
                for key, item in timing_lab.SCENARIOS.items()]})
        if self.command == "POST" and path == timing_lab.BASE + "/measure":
            result = timing_lab.measure(self.read_json())
            if result is None:
                raise ApiError(400, "Неизвестный сценарий замера.")
            return self.json(result)
        if self.command == "POST" and path == "/api/ai/workspace":
            return self.json(workspace_run(self.read_json()))
        if self.command == "POST" and path == "/api/ai/example":
            lesson = find_lesson(self.read_json().get("lessonId"))
            if not lesson.get("example") or not lesson["id"].startswith("ai-m"):
                raise ApiError(404, "В этом уроке нет примера Python.")
            if not JAVA_SLOTS.acquire(blocking=False):
                raise ApiError(429, "Исполнитель занят, попробуй запустить пример ещё раз.")
            try:
                return self.json(evaluate_python(lesson, lesson["example"], False, ""))
            finally:
                JAVA_SLOTS.release()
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
            if path == "/api/ai/rag":
                return self.json(course("llm-rag"))
            if path == "/api/ai/mm":
                return self.json(course("multimodal-audio"))
            if path == "/api/ai/cv":
                return self.json(course("vision-generative"))
            if path == "/api/ai/llm":
                return self.json(course("llm-training"))
            if path == "/api/ai/nlp":
                return self.json(course("nlp-transformers"))
            if path == "/api/ai/nn":
                return self.json(course("neural-networks"))
            if path == "/api/ai/ml":
                return self.json(course("ai-data-ml"))
            if path == "/api/ai/math":
                return self.json(course("ai-math"))
            if path == "/api/ai/course":
                return self.json(course("ai"))
            if path == "/api/devops/course":
                return self.json(course("devops"))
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
                    return self.json(postgres_lab.preview(data.get("code"), data.get("dataset") or postgres_lab.FIXTURES[0][0]))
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
        if path == "/api/run" and lesson["kind"] not in {"python", "java", "junit", "sql"}:
            raise ApiError(400, "Свободный запуск доступен для Python, Java, JUnit и запросов SQL.")
        if lesson["kind"] in {"python", "java", "junit"}:
            code = data.get("code")
            save_draft(lesson["id"], code)
            if not JAVA_SLOTS.acquire(blocking=False):
                raise ApiError(429, "Исполнитель уже проверяет решение. Повтори отправку через несколько секунд.")
            try:
                if lesson["kind"] == "python":
                    result = evaluate_python(lesson, code, path == "/api/check", data.get("input", ""))
                    if path == "/api/run":
                        return self.json(result)
                elif lesson["kind"] == "junit":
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
        elif lesson["kind"] == "proto":
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            result = proto_lab.check(lesson, draft)
        elif lesson["kind"] == "k6":
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            result = k6_lab.check(lesson, draft)
        elif lesson["kind"] == "lab":
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            result = check_lab(lesson, draft)
        elif lesson["kind"] in {"sql", "pgddl"}:
            draft = data.get("code")
            save_draft(lesson["id"], draft)
            with pg_slot():
                if path == "/api/run":
                    role = (lesson.get("dataset") or {}).get("role") or postgres_lab.FIXTURES[0][0]
                    return self.json(postgres_lab.preview(draft, role))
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
    Path(DATABASE).parent.mkdir(parents=True, exist_ok=True)
    http_lab.DATABASE = str(Path(DATABASE).with_name("http-lab.sqlite3"))
    http_lab.initialize()
    with database() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("CREATE TABLE IF NOT EXISTS masters_dossier (section TEXT PRIMARY KEY, body TEXT NOT NULL)")
        conn.execute("""CREATE TABLE IF NOT EXISTS lessons (
            id TEXT PRIMARY KEY, draft TEXT NOT NULL DEFAULT '', passed INTEGER NOT NULL DEFAULT 0,
            score INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, feedback TEXT)""")
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    ThreadingHTTPServer((host, port), Handler).serve_forever()
