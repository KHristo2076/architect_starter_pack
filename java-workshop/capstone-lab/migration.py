"""Local migration rehearsal on two disposable databases with different schemas."""
from collections import Counter
from contextlib import closing
from pathlib import Path
import sqlite3
import tempfile


MODES = ("clean", "resume", "mismatch", "return")

# These public keys and names are invented for the lesson. Issue display codes are mutable.
SOURCE = """
CREATE TABLE projects (k TEXT PRIMARY KEY, title TEXT NOT NULL);
CREATE TABLE users (k TEXT PRIMARY KEY, alias TEXT NOT NULL);
CREATE TABLE issues (k TEXT PRIMARY KEY, seq INTEGER NOT NULL UNIQUE,
    project TEXT NOT NULL REFERENCES projects(k), owner TEXT NOT NULL REFERENCES users(k),
    code TEXT NOT NULL, title TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE comments (k TEXT PRIMARY KEY, issue TEXT NOT NULL REFERENCES issues(k),
    author TEXT NOT NULL REFERENCES users(k), body TEXT NOT NULL);
CREATE TABLE history (k TEXT PRIMARY KEY, issue TEXT NOT NULL REFERENCES issues(k),
    author TEXT NOT NULL REFERENCES users(k), position INTEGER NOT NULL,
    prior TEXT NOT NULL, next TEXT NOT NULL, UNIQUE(issue,position));
CREATE TABLE acl (k TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(k),
    actor TEXT NOT NULL REFERENCES users(k), permission TEXT NOT NULL, UNIQUE(project,actor));

INSERT INTO projects VALUES ('P1','Афиша'), ('P2','Сопровождение');
INSERT INTO users VALUES ('U1','автор-01'), ('U2','автор-02'), ('U3','автор-03');
INSERT INTO issues VALUES
    ('I1',1,'P1','U1','SHOW-7','Проверить зал','DONE'),
    ('I2',2,'P1','U2','SHOW-9','Уточнить расписание','WORK'),
    ('I3',3,'P2','U3','OPS-4','Назначить дежурство','OPEN');
INSERT INTO comments VALUES
    ('C1','I1','U1','Зал готов'), ('C2','I1','U2','Места сверены'),
    ('C3','I2','U2','Расписание получено'), ('C4','I3','U3','График согласован');
INSERT INTO history VALUES
    ('H1','I1','U1',1,'OPEN','WORK'), ('H2','I1','U1',2,'WORK','DONE'),
    ('H3','I2','U2',1,'OPEN','WORK'), ('H4','I3','U3',1,'WORK','OPEN');
INSERT INTO acl VALUES
    ('G1','P1','U1','EDIT'), ('G2','P1','U3','READ'),
    ('G3','P1','U2','EDIT'), ('G4','P2','U3','EDIT');
"""

TARGET = """
CREATE TABLE spaces (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE, title TEXT NOT NULL);
CREATE TABLE people (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE, alias TEXT NOT NULL);
CREATE TABLE cards (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE,
    space INTEGER NOT NULL REFERENCES spaces, owner INTEGER NOT NULL REFERENCES people,
    display_code TEXT NOT NULL, title TEXT NOT NULL, stage TEXT NOT NULL);
CREATE TABLE notes (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE,
    card INTEGER NOT NULL REFERENCES cards, author INTEGER NOT NULL REFERENCES people, body TEXT NOT NULL);
CREATE TABLE changes (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE,
    card INTEGER NOT NULL REFERENCES cards, actor INTEGER NOT NULL REFERENCES people,
    ordinal INTEGER NOT NULL, prior TEXT NOT NULL, next TEXT NOT NULL, UNIQUE(card,ordinal));
CREATE TABLE grants (id INTEGER PRIMARY KEY, origin TEXT NOT NULL UNIQUE,
    space INTEGER NOT NULL REFERENCES spaces, actor INTEGER NOT NULL REFERENCES people,
    role TEXT NOT NULL, UNIQUE(space,actor));
CREATE TABLE checkpoint (id INTEGER PRIMARY KEY CHECK(id=1), last_issue INTEGER NOT NULL);
INSERT INTO checkpoint VALUES (1,0);
CREATE TABLE note_outbox (seq INTEGER PRIMARY KEY, note_id INTEGER NOT NULL UNIQUE REFERENCES notes);
"""

# Each entity keeps its durable identity mapping in the same row as its imported data.
TABLES = {"projects": "spaces", "users": "people", "issues": "cards",
          "comments": "notes", "history": "changes", "acl": "grants"}
SOURCE_ROWS = {
    "projects": "SELECT k,title FROM projects",
    "users": "SELECT k,alias FROM users",
    "issues": "SELECT k,project,owner,code,title,status FROM issues",
    "comments": "SELECT k,issue,author,body FROM comments",
    "history": "SELECT k,issue,author,position,prior,next FROM history",
    "acl": "SELECT k,project,actor,permission FROM acl",
}
TARGET_ROWS = {
    "projects": "SELECT origin,title FROM spaces",
    "users": "SELECT origin,alias FROM people",
    "issues": """SELECT c.origin,s.origin,u.origin,c.display_code,c.title,c.stage
                 FROM cards c JOIN spaces s ON c.space=s.id JOIN people u ON c.owner=u.id""",
    "comments": """SELECT n.origin,c.origin,u.origin,n.body
                    FROM notes n JOIN cards c ON n.card=c.id JOIN people u ON n.author=u.id""",
    "history": """SELECT h.origin,c.origin,u.origin,h.ordinal,h.prior,h.next
                  FROM changes h JOIN cards c ON h.card=c.id JOIN people u ON h.actor=u.id""",
    "acl": """SELECT g.origin,s.origin,u.origin,g.role FROM grants g
              JOIN spaces s ON g.space=s.id JOIN people u ON g.actor=u.id""",
}
STAGE = {"OPEN": "todo", "WORK": "active", "DONE": "complete"}
ROLE = {"READ": "viewer", "EDIT": "editor"}
# Convert observed target states back to the comparison vocabulary; preserve unknown values.
JIRA_STAGE = {v: k for k, v in STAGE.items()}
JIRA_ROLE = {v: k for k, v in ROLE.items()}


def connect(path):
    db = sqlite3.connect(path)
    db.execute("PRAGMA foreign_keys=ON")
    return db


def target_id(db, table, key):
    # Table names here always come from the fixed calls below.
    row = db.execute(f"SELECT id FROM {table} WHERE origin=?", (key,)).fetchone()
    if row is None:
        raise ValueError(f"Для ключа {key} отсутствует зависимость {table}.")
    return row[0]


def copy_dependencies(source, target):
    with target:
        target.executemany("INSERT INTO spaces(origin,title) VALUES (?,?) ON CONFLICT(origin) DO NOTHING",
                           source.execute(SOURCE_ROWS["projects"]))
        target.executemany("INSERT INTO people(origin,alias) VALUES (?,?) ON CONFLICT(origin) DO NOTHING",
                           source.execute(SOURCE_ROWS["users"]))
        for key, project, actor, permission in source.execute(SOURCE_ROWS["acl"]):
            target.execute("INSERT INTO grants(origin,space,actor,role) VALUES (?,?,?,?) ON CONFLICT(origin) DO NOTHING",
                           (key, target_id(target, "spaces", project), target_id(target, "people", actor),
                            ROLE[permission]))


class InterruptedImport(Exception):
    """The coordinator stops after the comment INSERT and before the issue's COMMIT."""


def copy_issue(source, target, seq, interrupt=False):
    # Source writes are stopped for this bounded rehearsal. Replayed rows are immutable.
    row = source.execute(SOURCE_ROWS["issues"] + " WHERE seq=?", (seq,)).fetchone()
    key, project, owner, code, title, state = row
    with target:
        target.execute("""INSERT INTO cards(origin,space,owner,display_code,title,stage)
                       VALUES (?,?,?,?,?,?) ON CONFLICT(origin) DO NOTHING""",
                       (key, target_id(target, "spaces", project), target_id(target, "people", owner),
                        code, title, STAGE[state]))
        card = target_id(target, "cards", key)
        for comment, _, actor, body in source.execute(SOURCE_ROWS["comments"] + " WHERE issue=?", (key,)):
            target.execute("""INSERT INTO notes(origin,card,author,body) VALUES (?,?,?,?)
                           ON CONFLICT(origin) DO NOTHING""",
                           (comment, card, target_id(target, "people", actor), body))
        if interrupt:
            raise InterruptedImport()
        for change, _, actor, pos, prior, after in source.execute(SOURCE_ROWS["history"] + " WHERE issue=?", (key,)):
            target.execute("""INSERT INTO changes(origin,card,actor,ordinal,prior,next) VALUES (?,?,?,?,?,?)
                           ON CONFLICT(origin) DO NOTHING""",
                           (change, card, target_id(target, "people", actor), pos, STAGE[prior], STAGE[after]))
        target.execute("UPDATE checkpoint SET last_issue=max(last_issue,?) WHERE id=1", (seq,))


def checkpoint(db):
    return db.execute("SELECT last_issue FROM checkpoint WHERE id=1").fetchone()[0]


def normalized_target(kind, row):
    values = list(row)
    if kind == "issues":
        values[-1] = JIRA_STAGE.get(values[-1], values[-1])
    elif kind == "history":
        values[-2:] = [JIRA_STAGE.get(v, v) for v in values[-2:]]
    elif kind == "acl":
        values[-1] = JIRA_ROLE.get(values[-1], values[-1])
    return tuple(values)


def compare(source, target):
    checks, differences = [], []
    duplicates = 0
    for kind, query in SOURCE_ROWS.items():
        expected = {r[0]: r[1:] for r in source.execute(query)}
        observed = [normalized_target(kind, r) for r in target.execute(TARGET_ROWS[kind])]
        actual = {r[0]: r[1:] for r in observed}
        duplicate_count = sum(n - 1 for n in Counter(r[0] for r in observed).values())
        duplicates += duplicate_count
        missing, extra = sorted(expected.keys() - actual), sorted(actual.keys() - expected)
        changed = sorted(k for k in expected.keys() & actual if expected[k] != actual[k])
        for key in missing:
            differences.append({"kind": kind, "key": key, "detail": "В Eva отсутствует запись."})
        for key in extra:
            differences.append({"kind": kind, "key": key, "detail": "В Jira отсутствует запись."})
        for key in changed:
            old, new = " · ".join(map(str, expected[key])), " · ".join(map(str, actual[key]))
            differences.append({"kind": kind, "key": key, "detail": f"Jira — {old}. Eva — {new}."})
        checks.append({"kind": kind, "sourceCount": len(expected), "targetCount": len(observed),
                       "missing": len(missing), "extra": len(extra), "changed": len(changed),
                       "ok": not (missing or extra or changed or duplicate_count)})
    return checks, differences, duplicates


def mapping(db):
    return [{"kind": kind, "source": key, "target": number}
            for kind, table in TABLES.items()
            for key, number in db.execute(f"SELECT origin,id FROM {table} ORDER BY id")]


def submit_note(target):
    # A successful Eva write and its return journal entry commit together.
    with target:
        card, author = target_id(target, "cards", "I2"), target_id(target, "people", "U1")
        allowed = target.execute("""SELECT 1 FROM cards c JOIN grants g ON g.space=c.space
                                  WHERE c.id=? AND g.actor=? AND g.role='editor'""", (card, author)).fetchone()
        if not allowed:
            raise ValueError("У автора нет роли для записи комментария в этом проекте.")
        cur = target.execute("INSERT INTO notes(origin,card,author,body) VALUES (?,?,?,?)",
                             ("EVA-N1", card, author,
                              "После перехода проверили время сеанса"))
        target.execute("INSERT INTO note_outbox(note_id) VALUES (?)", (cur.lastrowid,))


def apply_return_journal(source, target):
    rows = target.execute("""SELECT n.origin,c.origin,p.origin,n.body FROM note_outbox o
                            JOIN notes n ON o.note_id=n.id JOIN cards c ON n.card=c.id
                            JOIN people p ON n.author=p.id ORDER BY o.seq""").fetchall()
    with source:
        cur = source.executemany("INSERT INTO comments(k,issue,author,body) VALUES (?,?,?,?) "
                                 "ON CONFLICT(k) DO NOTHING", rows)
    return cur.rowcount


def run_migration(mode):
    if mode not in MODES:
        raise ValueError("Неизвестный режим переноса.")
    phases, checkpoints = [], []

    def phase(title, detail):
        phases.append({"title": title, "detail": detail})

    with tempfile.TemporaryDirectory(prefix="ticketflow-migration-") as folder:
        jira, eva = Path(folder) / "jira.db", Path(folder) / "eva.db"
        with closing(connect(jira)) as source, closing(connect(eva)) as target:
            source.executescript(SOURCE)
            target.executescript(TARGET)
            source.execute("PRAGMA query_only=ON")
            snapshot = {k: source.execute(f"SELECT count(*) FROM {k}").fetchone()[0] for k in TABLES}
            phase("Снимок источника", "Запись пользователей в Jira приостановлена на время репетиции. "
                  "У копии 3 задачи, 4 комментария и 4 правила доступа. У каждой сущности есть устойчивый ключ.")
            copy_dependencies(source, target)
            phase("Зависимости перенесены", "Пространства и участники получили свои числовые ID в Eva. "
                  "Правила доступа ссылаются на эти ID.")
            copy_issue(source, target, 1)
            checkpoints.append({"stage": "Первая задача зафиксирована", "value": checkpoint(target)})
            if mode == "resume":
                try:
                    copy_issue(source, target, 2, interrupt=True)
                except InterruptedImport:
                    phase("Обрыв внутри второй задачи", "Исполнитель успел вставить задачу I2 и комментарий C3. "
                          "Исключение перед COMMIT откатило всю эту порцию. Соединения закрыты.")

        # Re-open real files and continue from the destination's own committed checkpoint.
        with closing(connect(jira)) as source, closing(connect(eva)) as target:
            source.execute("PRAGMA query_only=ON")
            last = checkpoint(target)
            replay = None
            if mode == "resume":
                checkpoints.append({"stage": "Чтение после перезапуска", "value": last})
                before = mapping(target)
                issue_left = target.execute("SELECT count(*) FROM cards WHERE origin='I2'").fetchone()[0]
                note_left = target.execute("SELECT count(*) FROM notes WHERE origin='C3'").fetchone()[0]
                copy_issue(source, target, last)
                replay = {"checkpoint": last, "partialIssues": issue_left, "partialComments": note_left,
                          "beforeMappings": len(before), "afterMappings": len(mapping(target)),
                          "sameMappings": before == mapping(target)}
                phase("Повтор подтверждённой порции", f"После открытия файлов осталось строк I2 — {issue_left}, "
                      f"C3 — {note_left}. Повтор порции {last} сохранил прежние соответствия ключей "
                      f"({len(before)} → {replay['afterMappings']}).")
            for (seq,) in source.execute("SELECT seq FROM issues WHERE seq>? ORDER BY seq", (last,)):
                copy_issue(source, target, seq)
                checkpoints.append({"stage": f"Задача {seq} зафиксирована", "value": checkpoint(target)})
            if mode == "mismatch":
                with target:
                    target.execute("UPDATE grants SET role='editor' WHERE origin='G2'")
                phase("Ошибка преобразования роли", "В копию внесена учебная ошибка в правило G2. "
                      "Количество правил осталось прежним.")
            checks, diffs, duplicates = compare(source, target)
            switched = all(item["ok"] for item in checks)
            active = "Eva" if switched else "Jira"
            returned = None
            if not switched:
                outcome = "Переключение остановлено. Пользователи возвращаются к записи в Jira."
                phase("Запрет переключения", "Сверка обнаружила расхождение. Маршрут записи остаётся в Jira.")
            else:
                phase("Проверка перед переключением", "Совпали ключи, связи, авторы, содержимое, порядок истории "
                      "и права. Новые учебные записи направляются в Eva.")
                outcome = "Сверка пройдена. Активная система — Eva."
            if mode == "return" and switched:
                submit_note(target)
                target.execute("PRAGMA query_only=ON")
                before_return, _, _ = compare(source, target)
                gap = next(x["extra"] for x in before_return if x["kind"] == "comments")
                phase("Пауза записи перед возвратом", f"В Eva подтверждён новый комментарий EVA-N1. "
                      f"Число комментариев Eva, которых пока нет в Jira, — {gap}. Обратный маршрут пока закрыт.")
                with closing(connect(jira)) as writer:
                    inserted = apply_return_journal(writer, target)
                    repeated = apply_return_journal(writer, target)
                checks, diffs, duplicates = compare(source, target)
                verified = all(item["ok"] for item in checks)
                returned = {"commentKey": "EVA-N1", "acceptedInEva": gap == 1,
                            "appliedToJira": inserted, "replayInserted": repeated, "verified": verified}
                if verified:
                    active = "Jira"
                    outcome = "Возврат в Jira завершён. Подтверждённый комментарий доступен в обеих базах."
                else:
                    outcome = "Контрольная сверка обнаружила расхождение. Переключение обратно в Jira заблокировано."
                phase("Сверка после обратного переноса", f"Журнал добавил строк в Jira — {inserted}, "
                      f"повтор добавил {repeated}. Активная система — {active}.")
            totals = {"sourceComments": source.execute("SELECT count(*) FROM comments").fetchone()[0],
                      "targetComments": target.execute("SELECT count(*) FROM notes").fetchone()[0]}
            return {"mode": mode, "sourceName": "Jira", "targetName": "Eva", "active": active,
                    "outcome": outcome, "switched": switched, "snapshot": snapshot, "checkpoints": checkpoints,
                    "mapping": mapping(target), "phases": phases, "checks": checks, "differences": diffs,
                    "duplicates": duplicates, "returnEvidence": returned, "replayEvidence": replay, "totals": totals}
