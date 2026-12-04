"""Assemble the Python course from authored lessons and private grading cases."""
import json
from pathlib import Path


def with_sample(lesson, sample):
    return {
        **lesson,
        "sampleInput": sample["input"],
        "theory": [
            *lesson["theory"],
            {
                "title": "Пример ввода и вывода",
                "text": sample["name"],
                "code": f"Ввод\n{sample['input']}\n\nВывод\n{sample['expected']}",
            },
        ],
    }


def blocks(app_dir):
    course = json.loads((app_dir / "static/ai-python-course.json").read_text())
    authored = json.loads((app_dir / "content/ai/python-lessons.json").read_text())
    exercises = json.loads(Path(__file__).with_name("ai-exercises.json").read_text())
    result = []
    for index, module in enumerate(course["modules"]):
        key = module["id"]
        lab = module["lab"]
        exercise = exercises[key]
        content = authored[key]

        # Keep the legacy IDs and option order so existing drafts still refer to the same answers.
        options = list(exercise["distractors"])
        answer = (index + 1) % 3
        options.insert(answer, lab["answer"])
        quiz = {
            **content["quiz"],
            "id": f"ai-{key}-quiz",
            "kind": "choice",
            "task": lab["question"],
            "options": options,
            "answer": answer,
            "explanation": lab["answer"],
            "example": lab["code"],
        }
        quiz["theory"] = [
            *quiz["theory"],
            {
                "title": "Предскажи вывод и запусти код",
                "text": "Сначала назови ожидаемый результат. Кнопка запуска ниже выполнит этот пример в учебной среде.",
                "code": lab["code"],
            },
            {"title": "Сверь результат", "text": lab["output"]},
        ]
        code = {
            **content["code"],
            "id": f"ai-{key}-code",
            "kind": "python",
            **{field: exercise[field] for field in ("title", "task", "starter", "hints", "tests")},
        }
        extra = content["extra"]
        extra = with_sample(extra, extra["tests"][0])
        if key == "m14":
            code["contract"] = course["capstone"]["onlineRequirements"]
            code["sampleInput"] = exercise["tests"][0]["input"]
            code["theory"] += [
                {
                    "title": "Назначь выборку по ID",
                    "text": "После перестановки строк каждая запись должна остаться в прежней выборке. Первый байт SHA-256 от seed:id даёт стабильную корзину.",
                    "code": 'from hashlib import sha256\nkey = f"{seed}:{row_id}".encode("utf-8")\nbucket = sha256(key).digest()[0] % 10',
                },
                {
                    "title": "Сравни расстояния до центров",
                    "text": "Стандартизируй оба признака по статистике train. Найди среднее преобразованных точек каждого класса в train. Для контрольной точки сравни суммы квадратов расстояний до центров. При равенстве выбери fast.",
                    "diagram": ["CSV или JSONL", "Валидация", "Split по ID", "Обучение на train", "JSON-отчёт"],
                },
                {
                    "title": "Пройди приёмку",
                    "text": "Пробный запуск показывает отчёт на выбранном файле. Приёмка меняет порядок записей и значения test, проверяет оба формата и испорченные данные. Ошибки строк должны указывать файл, номер и причину в stderr.",
                },
            ]
            lessons = [quiz, extra, code]
        else:
            lessons = [quiz, with_sample(code, exercise["tests"][0]), extra]
        foundations = [with_sample(item, item["tests"][0]) for item in content.get("foundations", [])]
        result.append({"id": key, "title": module["title"], "lessons": foundations + lessons})
    return result
