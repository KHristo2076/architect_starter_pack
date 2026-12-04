"""Grade student-edited proto3 schema text against wire-compatibility rules.

The classroom subset: messages with scalar fields, reserved statements and unary RPCs.
The check compares the edited schema with the version the student started from,
so an old reader keeps working after the change.
"""
import re

MAX_TEXT = 16_000
FIELD = re.compile(r"^\s*(?:(optional|repeated)\s+)?([\w.]+)\s+(\w+)\s*=\s*(\d+)\s*(?:\[[^\]]*\])?\s*;")
RESERVED = re.compile(r"^\s*reserved\s+([^;]+);", re.M)
RPC = re.compile(r"\brpc\s+(\w+)\s*\(")


def strip_comments(text):
    text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
    return re.sub(r"//[^\n]*", "", text)


def blocks(text, keyword):
    result = {}
    for match in re.finditer(rf"\b{keyword}\s+(\w+)\s*\{{", text):
        name = match.group(1)
        depth = 1
        index = match.end()
        while index < len(text) and depth:
            if text[index] == "{":
                depth += 1
            elif text[index] == "}":
                depth -= 1
            index += 1
        if depth:
            raise ValueError(f"Не закрыта фигурная скобка блока {keyword} {name}.")
        result[name] = text[match.end():index - 1]
    return result


def parse_reserved(body):
    numbers, names = set(), set()
    for match in RESERVED.finditer(body):
        for part in match.group(1).split(","):
            part = part.strip()
            if not part:
                continue
            if part.startswith('"'):
                names.add(part.strip('"'))
            elif " to " in part:
                first, last = part.split(" to ")
                if first.strip().isdecimal() and last.strip().isdecimal():
                    numbers.update(range(int(first), int(last) + 1))
            elif part.isdecimal():
                numbers.add(int(part))
    return numbers, names


def parse(text):
    if len(text) > MAX_TEXT:
        raise ValueError("Схема должна быть объёмом до 16 000 символов.")
    if "proto3" not in text:
        raise ValueError("Укажи syntax = \"proto3\"; в начале схемы.")
    text = strip_comments(text)
    if text.count("{") != text.count("}"):
        raise ValueError("Проверь парные фигурные скобки.")
    messages = {}
    for name, body in blocks(text, "message").items():
        fields = {}
        numbers, names = parse_reserved(body)
        for line in body.splitlines():
            if not line.strip() or RESERVED.match(line):
                continue
            match = FIELD.match(line)
            if not match:
                raise ValueError("Не удалось разобрать строку: " + line.strip()[:120])
            label, field_type, field_name, number = match.groups()
            fields[int(number)] = (label or "", field_type, field_name)
        messages[name] = {"fields": fields, "reserved_numbers": numbers, "reserved_names": names}
    if not messages:
        raise ValueError("В схеме не найдено ни одного message.")
    services = {name: set(RPC.findall(body)) for name, body in blocks(text, "service").items()}
    return messages, services


def check_structure(messages):
    problems = []
    for name, message in messages.items():
        fields = message["fields"]
        if not fields and not message["reserved_numbers"] and not message["reserved_names"]:
            problems.append(f"message {name}: пустое сообщение без полей и reserve.")
        for number, (_, _, field_name) in fields.items():
            if not 1 <= number <= 536_870_911:
                problems.append(f"Поле {field_name}: номер {number} вне допустимого диапазона.")
            if 19_000 <= number <= 19_999:
                problems.append(f"Поле {field_name}: номера 19000–19999 заняты реализацией Protobuf.")
            if number in message["reserved_numbers"]:
                problems.append(f"Поле {field_name} = {number}: номер входит в reserved и не может использоваться.")
            if field_name in message["reserved_names"]:
                problems.append(f"Поле {field_name}: имя входит в reserved и не может использоваться.")
    return problems


def check_compatible(before, after):
    problems = []
    for message_name, old in before.items():
        new = after.get(message_name)
        if new is None:
            problems.append(f"message {message_name}: сообщение удалено. Старые читатели его ждут.")
            continue
        for number, (label, field_type, field_name) in old["fields"].items():
            current = new["fields"].get(number)
            if current is None:
                if number not in new["reserved_numbers"] and field_name not in new["reserved_names"]:
                    problems.append(
                        f"Поле {field_name} = {number} удалено без reserve: "
                        "номер и имя нужно зарезервировать, иначе новое поле сможет занять их.")
                continue
            new_label, new_type, new_name = current
            if new_name != field_name:
                problems.append(f"Поле = {number}: имя изменено с {field_name} на {new_name}. "
                                "Переименование ломает чтение по имени.")
            if new_type != field_type:
                problems.append(f"Поле {field_name} = {number}: тип изменён с {field_type} на {new_type}. "
                                "Старые читатели разберут байты по-разному.")
            if (new_label == "repeated") != (label == "repeated"):
                problems.append(f"Поле {field_name} = {number}: менять repeated нельзя — "
                                "меняется представление на проводе.")
    return problems


def check_require(lesson, messages, services):
    problems = []
    for rule in lesson.get("require", []):
        kind = rule["kind"]
        if kind == "field":
            message = messages.get(rule["message"], {"fields": {}})
            found = [f for f in message["fields"].values() if f[2] == rule["name"]]
            if not found:
                problems.append(f"Добавь поле {rule['name']} в message {rule['message']}.")
                continue
            label, field_type, _ = found[0]
            if label != rule["label"] or field_type != rule["fieldType"]:
                problems.append(f"Поле {rule['name']} должно быть объявлено как "
                                f"{rule['label']} {rule['fieldType']} {rule['name']} = <свободный номер>;")
        elif kind == "reserved-number":
            message = messages.get(rule["message"], {"reserved_numbers": set()})
            if rule["number"] not in message["reserved_numbers"]:
                problems.append(f"Добавь reserved {rule['number']}; в message {rule['message']}.")
        elif kind == "reserved-name":
            message = messages.get(rule["message"], {"reserved_names": set()})
            if rule["name"] not in message["reserved_names"]:
                problems.append(f"Добавь reserved \"{rule['name']}\"; в message {rule['message']}.")
        elif kind == "rpc":
            if rule["name"] not in services.get(rule["service"], set()):
                problems.append(f"Добавь rpc {rule['name']} в service {rule['service']}.")
    return problems


def named_check(name, problems, success):
    return {"name": name, "passed": not problems,
            "detail": success if not problems else " ".join(problems[:3])}


def check(lesson, draft):
    if not isinstance(draft, str) or not draft.strip():
        return {"passed": False, "score": 0, "summary": "Введи текст схемы proto3.",
                "checks": [{"name": "Схема", "passed": False, "detail": "Пустой редактор."}]}
    try:
        after, services = parse(draft)
    except ValueError as error:
        return {"passed": False, "score": 0, "summary": "Схема не разобрана.",
                "checks": [{"name": "Разбор proto3", "passed": False, "detail": str(error)}]}
    before, _ = parse(lesson["before"])
    checks = [
        named_check("Структура и номера полей", check_structure(after),
                    "Поля, номера и reserved оформлены верно."),
        named_check("Совместимость со старой версией", check_compatible(before, after),
                    "Старый читатель разберёт новое сообщение: поля и номера сохранены."),
        named_check("Требование задания", check_require(lesson, after, services),
                    "Изменение схемы выполнено по условию."),
    ]
    good = sum(c["passed"] for c in checks)
    return {"passed": good == len(checks), "score": round(100 * good / len(checks)),
            "summary": f"Пройдено проверок: {good} из {len(checks)}.", "checks": checks}
