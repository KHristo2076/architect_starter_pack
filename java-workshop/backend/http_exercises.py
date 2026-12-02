"""Grade the TicketFlow operation fragment and the client's retry timeline."""
import json


def mapping(value):
    return value if isinstance(value, dict) else {}


def check(name, passed, success, hint):
    return {"name": name, "passed": passed, "detail": success if passed else hint}


def check_operation(document):
    operation = mapping(document)
    body = mapping(operation.get("requestBody"))
    content = mapping(mapping(body.get("content")).get("application/json"))
    schema = mapping(content.get("schema"))
    properties = mapping(schema.get("properties"))
    event = mapping(properties.get("eventId"))
    seat = mapping(properties.get("seat"))
    seats = seat.get("enum")
    valid_seats = isinstance(seats, list) and len(seats) == 4 and all(s in seats for s in ("A1", "A2", "B1", "B2"))
    required = schema.get("required")
    responses = mapping(operation.get("responses"))
    created = mapping(responses.get("201"))
    headers = mapping(created.get("headers"))
    location = next((mapping(value) for name, value in headers.items() if name.lower() == "location"), {})

    def described(response):
        description = mapping(response).get("description")
        return isinstance(description, str) and bool(description.strip())

    return [
        check("Тело запроса", body.get("required") is True and schema.get("type") == "object",
              "Операция требует JSON-объект.", "Проверь requestBody.required и тип schema для application/json."),
        check("Поля бронирования",
              set(properties) == {"eventId", "seat"}
              and event.get("type") == "string" and event.get("const") == "concert"
              and seat.get("type") == "string" and valid_seats
              and isinstance(required, list) and len(required) == 2 and "eventId" in required and "seat" in required
              and schema.get("additionalProperties") is False,
              "Без события и места запрос неполон. Посторонние поля запрещены.",
              "У обоих полей тип string. Проверь const события, enum мест, список schema.required и additionalProperties: false."),
        check("Адрес созданной брони",
              described(created) and mapping(location.get("schema")).get("type") == "string",
              "Клиент найдёт ресурс по заголовку Location в ответе 201.",
              "В responses добавь описание 201 и заголовок Location со строковой schema."),
        check("Ответы на ошибки", all(described(responses.get(code)) for code in ("409", "422")),
              "У конфликта и ошибки валидации есть отдельные описания.",
              "Опиши в responses два ответа с непустым description. 409 — конфликт, 422 — ошибка данных."),
    ]


def check_sequence(lesson, sequence):
    chosen = sequence if isinstance(sequence, list) else []
    expected = lesson["answer"]
    checks = []
    for index, step in enumerate(expected):
        placed = len(chosen) > index and chosen[index] == step
        checks.append(check(f"Событие {index + 1}", placed, lesson["feedback"][index],
                            lesson["explanation"][index]))
    if len(chosen) > len(expected):
        checks.append(check("Длина цепочки", False, "", "Каждое событие должно встретиться ровно один раз."))
    return checks


def check_http_exercise(lesson, draft):
    try:
        value = json.loads(draft)
    except (ValueError, RecursionError) as error:
        detail = (f"Строка {error.lineno}, столбец {error.colno}. Проверь кавычки, запятые и парные скобки."
                  if isinstance(error, json.JSONDecodeError) else "Проверь структуру JSON.")
        return {"passed": False, "score": 0, "summary": "Пока не удалось прочитать решение.",
                "checks": [check("Формат JSON", False, "", detail)]}
    checks = check_sequence(lesson, value) if lesson["kind"] == "sequence" else check_operation(value)
    count = sum(item["passed"] for item in checks)
    return {"passed": count == len(checks), "score": round(100 * count / len(checks)),
            "summary": f"Пройдено проверок: {count} из {len(checks)}.", "checks": checks}
