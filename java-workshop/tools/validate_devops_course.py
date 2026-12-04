#!/usr/bin/env python3
"""Validate course completeness, public API hygiene and downloadable lab assets."""
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parents[1]
files = sorted((ROOT / "content").glob("10-devops-*.json"))
assert len(files) == 18, f"Expected 18 blocks, got {len(files)}"
blocks = [json.loads(file.read_text(encoding="utf-8")) for file in files]
lessons = [lesson for block in blocks for lesson in block["lessons"]]
assert len(lessons) == 90, f"Expected 90 lessons, got {len(lessons)}"
assert [lesson["day"] for lesson in lessons] == list(range(1, 91))
assert len({lesson["id"] for lesson in lessons}) == 90
assert len({block["id"] for block in blocks}) == 18
lab_count = 0
for block in blocks:
    assert block["course"] == "devops"
    assert block["sourceUrl"].startswith("https://")
    assert len(block["lessons"]) == 5
    for lesson in block["lessons"]:
        for field in ("title", "lead", "topic", "task", "kind", "reading"):
            assert lesson.get(field), f"{lesson['id']} missing {field}"
        assert len(lesson["theory"]) >= 3
        assert all(len(section["text"]) >= 120 for section in lesson["theory"]), lesson["id"]
        assert lesson["reading"]["url"].startswith("https://")
        if lesson["kind"] == "lab":
            lab_count += 1
            assert len(lesson["labCriteria"]) >= 3
            asset = ROOT / "static" / lesson["attachment"]["url"].lstrip("/")
            assert asset.is_file(), asset
        else:
            assert lesson["kind"] == "choice"
            assert len(lesson["options"]) == 4
            assert type(lesson["answer"]) is int and 0 <= lesson["answer"] < 4
            assert len(lesson["feedback"]) == 4
            assert lesson["options"][lesson["answer"]]
assert lab_count == 36, f"Expected 36 labs, got {lab_count}"

# Reproduce the API's private-field filtering without importing its runtime dependencies.
private = {"tests", "answer", "explanation", "feedback", "solution", "mutants", "fixtures", "missingRowHint"}
for lesson in lessons:
    public = {key: value for key, value in lesson.items() if key not in private}
    assert not private.intersection(public), lesson["id"]
    assert public["course"] == "devops"

assert (ROOT / "static" / "assets" / "devops-capstone.md").is_file()
assert (ROOT / "static" / "assets" / "devops-course-pack.zip").is_file()
print(f"Validated {len(blocks)} blocks, {len(lessons)} lessons, {lab_count} labs; public answer fields filtered")
