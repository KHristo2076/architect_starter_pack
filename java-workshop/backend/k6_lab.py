"""Check a student-written k6 profile structurally, then measure it on the load lab."""
import json
import re
import urllib.error
import urllib.request

LAB_URL = "http://load-lab:8080/k6/custom"
MAX_SCRIPT = 20_000
OPERATIONS = ("catalog", "reserve", "payment")


class LabDown(Exception):
    pass


def structural(lesson, script):
    problems = []
    if len(script.encode(errors="replace")) > MAX_SCRIPT:
        problems.append("Профиль должен быть объёмом до 20 000 байт.")
        return problems
    if script.count("{") != script.count("}"):
        problems.append("Проверь парные фигурные скобки в сценарии.")
    if "/bench/" not in script:
        problems.append("Обращения должны идти к учебной кассе /bench/ внутри лаборатории.")
    if not re.search(r"name:\s*(?:operation|['\"])", script):
        problems.append("Помечай запросы тегом name, чтобы считать смесь операций.")
    for operation in lesson.get("operations", OPERATIONS):
        if f"{operation}_calls" not in script:
            problems.append(f"Добавь счётчик {operation}_calls через new Counter — по нему стенд прочитает смесь.")
    model = lesson.get("arrivalModel")
    if model and model not in script:
        problems.append(f"Используй открытую модель поступления: executor: '{model}'.")
    for rate in re.findall(r"rate:\s*(\d+)", script):
        if not 1 <= int(rate) <= 100:
            problems.append("Интенсивность rate должна быть от 1 до 100 итераций в секунду.")
    for duration in re.findall(r"duration:\s*['\"](\d+)s['\"]", script):
        if int(duration) > 12:
            problems.append("Для учебного прогона ограничь duration 12 секундами.")
    return problems


def run_on_lab(script):
    request = urllib.request.Request(LAB_URL, data=json.dumps({"script": script}).encode(),
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            return json.loads(response.read())
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
        raise LabDown(str(error)) from error


def trial_report(trial):
    return (f"Выполнено запросов: {trial['total']} (просмотр {trial['catalog']}, бронь {trial['reserve']}, "
            f"оплата {trial['payment']}), ошибок {trial['errors']}, dropped_iterations {trial.get('dropped', 0)}. "
            f"p95 {trial['p95Ms']:.1f} мс, пик очереди {trial['maxQueued']}, занятых слотов {trial['maxActive']}.")


def check(lesson, script):
    if not isinstance(script, str) or not script.strip():
        return {"passed": False, "score": 0, "summary": "Введи профиль k6.",
                "checks": [{"name": "Профиль", "passed": False, "detail": "Пустой редактор."}]}
    problems = structural(lesson, script)
    if problems:
        return {"passed": False, "score": 0, "summary": "Проверь структуру профиля.",
                "checks": [{"name": "Структура профиля", "passed": False, "detail": " ".join(problems[:3])}]}
    try:
        result = run_on_lab(script)
    except LabDown as error:
        return {"passed": False, "score": 0, "summary": "Нагрузочная лаборатория недоступна. Черновик сохранён, повтори проверку.",
                "checks": [{"name": "Стенд", "passed": False, "detail": str(error)[:250]}]}
    trial = result["trials"][0]
    expect = lesson["expect"]
    checks = [{"name": "Выполнение профиля", "passed": True,
               "detail": "k6 завершил прогон. " + trial_report(trial)}]
    total_ok = expect["total"][0] <= trial["total"] <= expect["total"][1]
    checks.append({"name": "Интенсивность и длительность", "passed": total_ok,
                   "detail": trial_report(trial) if total_ok else
                   f"Ожидалось запросов от {expect['total'][0]} до {expect['total'][1]}, получено {trial['total']}. "
                   "Сверь rate и duration в scenarios."})
    mix_ok = all(expect["mix"][op][0] <= trial[op] <= expect["mix"][op][1] for op in expect["mix"])
    checks.append({"name": "Смесь чтений и записей", "passed": mix_ok,
                   "detail": "Смесь соответствует профилю задания." if mix_ok else
                   f"Смесь не та. Просмотр {trial['catalog']}, бронь {trial['reserve']}, оплата {trial['payment']}. "
                   "Проверь, как выбирается операция на итерацию."})
    errors_ok = (trial["errors"] == 0) if expect.get("errors") == 0 else (trial["errors"] > 0)
    checks.append({"name": "Ошибки", "passed": errors_ok,
                   "detail": "Ошибок нет: касса отвечала на все запросы." if errors_ok and trial["errors"] == 0 else
                   f"Ошибок {trial['errors']}. Прочитай их как симптом очереди." if errors_ok else
                   f"Ожидалось ошибок: {expect.get('errors')}, получено {trial['errors']}. "
                   f"Пик очереди {trial['maxQueued']}. Измени профиль или лимит и повтори."})
    good = sum(c["passed"] for c in checks)
    return {"passed": good == len(checks), "score": round(100 * good / len(checks)),
            "summary": f"Пройдено проверок: {good} из {len(checks)}.", "checks": checks,
            "protocol": trial}
