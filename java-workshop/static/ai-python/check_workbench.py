"""Run the published Workbench acceptance checks against your local CLI."""

import csv
import hashlib
import json
import math
import re
import subprocess
import sys
import tempfile
from pathlib import Path


DATA = Path(__file__).resolve().parent
STATS = {
    "mean": (213.8235294117647, 132.11764705882354),
    "scale": (98.27287058708322, 75.82090535321585),
}
SCORE = {"validation": 6 / 7, "test": 5 / 6}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def run(path, *, default_seed=False):
    command = [sys.executable, "-m", "workbench", str(path)]
    if not default_seed:
        command.extend(["--seed", "42"])
    return subprocess.run(
        command, capture_output=True, encoding="utf-8", timeout=15, check=False,
    )


def close(actual, expected):
    return type(actual) in (int, float) and math.isclose(
        actual, expected, rel_tol=1e-8, abs_tol=1e-8,
    )


def inspect_report(path, *, default_seed=False):
    result = run(path, default_seed=default_seed)
    require(result.returncode == 0, f"{path.name}: {result.stderr.strip() or 'ожидался код 0'}")
    report = json.loads(result.stdout)
    require(report["seed"] == 42, "seed отличается от 42")
    require(report["sha256"] == hashlib.sha256(path.read_bytes()).hexdigest(), "неверный SHA-256")
    require(report["counts"] == {"train": 17, "validation": 7, "test": 6}, "неверные размеры выборок")
    for name, expected in STATS.items():
        actual = report["train_stats"][name]
        require(len(actual) == len(expected) and all(close(a, e) for a, e in zip(actual, expected)),
                f"неверная статистика train_stats.{name}")
    return report


def check_score(report):
    for name, expected in SCORE.items():
        require(close(report["accuracy"][name], expected), f"неверная accuracy.{name}")


def check_invalid(path, number):
    result = run(path)
    prefix = f"{path.name}: ошибка входных данных"
    require(result.returncode != 0, f"{prefix} должна дать ненулевой код")
    require(not result.stdout.strip(), f"{prefix} не должна печатать отчёт")
    require(path.name in result.stderr and re.search(rf"\b{number}\b", result.stderr),
            f"{prefix} должна указать имя файла и строку {number}. Получено {result.stderr!r}")


def main():
    csv_path = DATA / "events.csv"
    jsonl_path = DATA / "events.jsonl"
    first = inspect_report(csv_path)
    check_score(first)
    check_score(inspect_report(jsonl_path))
    check_score(inspect_report(csv_path, default_seed=True))
    print("OK · оба формата, повторяемый запуск и seed по умолчанию")

    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        with csv_path.open(encoding="utf-8", newline="") as file:
            reader = csv.DictReader(file)
            fields, rows = reader.fieldnames, list(reader)

        reversed_path = root / "reversed.csv"
        with reversed_path.open("w", encoding="utf-8", newline="") as file:
            writer = csv.DictWriter(file, fieldnames=fields)
            writer.writeheader()
            writer.writerows(reversed(rows))
        check_score(inspect_report(reversed_path))

        changed_path = root / "test_modified.jsonl"
        events = [json.loads(line) for line in jsonl_path.read_text(encoding="utf-8").splitlines()]
        next(event for event in events if event["id"] == "ev-07")["latency_ms"] = 1_000_000
        changed_path.write_text("".join(json.dumps(event) + "\n" for event in events), encoding="utf-8")
        changed = inspect_report(changed_path)
        require(close(changed["accuracy"]["validation"], SCORE["validation"]),
                "изменение test повлияло на validation")
        print("OK · порядок входа и защита от утечки из test")

        fixtures = {
            "bad_number.csv": (csv_path.read_text(encoding="utf-8") + "bad,NaN,25,fast\n", 32),
            "bad_json.jsonl": (jsonl_path.read_text(encoding="utf-8") + "{broken}\n", 31),
            "bad_tokens.jsonl": ('{"id":"q","latency_ms":0,"tokens":true,"label":"fast"}\n', 1),
            "bad_duplicate.csv": (csv_path.read_text(encoding="utf-8") + "ev-01,10,25,fast\n", 32),
        }
        for name, (body, number) in fixtures.items():
            path = root / name
            path.write_text(body, encoding="utf-8")
            check_invalid(path, number)
        print("OK · NaN, битый JSON, логическое число и повторный ID")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, KeyError, TypeError, subprocess.TimeoutExpired) as error:
        print(f"Проверка не пройдена. {error}", file=sys.stderr)
        sys.exit(1)
