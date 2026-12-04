#!/usr/bin/env python3
"""Export lab guides and the authored course as downloadable static assets."""
from pathlib import Path
import re
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
COURSE = ROOT.parent / "devops-course"
TARGET = ROOT / "static" / "assets"
LAB_TARGET = TARGET / "devops-labs"
LAB_TARGET.mkdir(parents=True, exist_ok=True)
text = (COURSE / "LABS.md").read_text(encoding="utf-8")
matches = list(re.finditer(r"^## L(\d{2})\. ", text, flags=re.MULTILINE))
for index, match in enumerate(matches):
    end = matches[index + 1].start() if index + 1 < len(matches) else text.find("\n---\n\n# Финальная", match.start())
    if end < 0:
        end = len(text)
    number = match.group(1)
    body = text[match.start():end].strip() + "\n"
    (LAB_TARGET / f"L{number}.md").write_text(body, encoding="utf-8")
shutil.copyfile(COURSE / "CAPSTONE.md", TARGET / "devops-capstone.md")
archive = TARGET / "devops-course-pack.zip"
excluded = {".venv", "__pycache__", ".pytest_cache", ".DS_Store"}
with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
    for path in sorted(COURSE.rglob("*")):
        if path.is_file() and not excluded.intersection(path.relative_to(COURSE).parts):
            bundle.write(path, Path("devops-course") / path.relative_to(COURSE))
print(f"Exported {len(matches)} lab guides, capstone and {archive.name}")
