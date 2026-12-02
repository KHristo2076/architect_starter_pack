"""Build the lab from one Git commit and export its tested candidate image."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
from urllib.request import Request, urlopen
from uuid import uuid4


LAB = Path(__file__).resolve().parent
ROLES = ("stable", "candidate")


class ReleaseError(Exception):
    pass


def require(condition, message):
    if not condition:
        raise ReleaseError(message)


def output(*command, cwd=None, env=None):
    return subprocess.check_output(command, cwd=cwd, env=env, text=True).strip()


def snapshot(destination):
    repo = output("git", "rev-parse", "--show-toplevel", cwd=LAB)
    revision = output("git", "rev-parse", "--verify", "HEAD^{commit}", cwd=repo)
    prefix = output("git", "rev-parse", "--show-prefix", cwd=LAB).rstrip("/")
    tree = f"{revision}:{prefix}" if prefix else revision
    archive = destination.parent / "source.tar"
    subprocess.run(["git", "archive", "--format=tar", "-o", str(archive), tree], check=True, cwd=repo)
    with tarfile.open(archive, "r:") as source:
        source.extractall(destination, filter="data")
    require((destination / "compose.yaml").is_file(), "В снимке коммита отсутствует compose.yaml.")
    return revision


def api(base, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    request = Request(base + path, data=data, headers={"Content-Type": "application/json"})
    with urlopen(request, timeout=35) as response:
        return json.load(response)


def verified_artifacts(compose, env, base, revision):
    config = json.loads(output(*compose, "config", "--format", "json", env=env))["services"]
    identities = api(base, "/api/identity")["services"]
    rows = {row["role"]: row for row in identities}
    require(len(identities) == len(ROLES) and set(rows) == set(ROLES), "Нужны паспорта обеих касс.")
    artifacts = {}
    for role in ROLES:
        service = "release-" + role
        expected_version = config[service]["build"]["args"]["RELEASE_VERSION"]
        container = output(*compose, "ps", "-q", service, env=env)
        image_id = output("docker", "container", "inspect", "-f", "{{.Image}}", container)
        image = json.loads(output("docker", "image", "inspect", image_id))[0]
        labels = image["Config"]["Labels"]
        row = rows[role]
        require(row["live"] and row["ready"] and row["environment"] == "ci", f"{service} не готов в среде ci.")
        require(row["version"] == labels["org.opencontainers.image.version"] == expected_version and
                row["revision"] == labels["org.opencontainers.image.revision"] == revision,
                f"Версия или ревизия {service} расходится с метками проверяемого образа.")
        jar_hash = output(*compose, "exec", "-T", service, "sha256sum", "/app/cashdesk.jar", env=env).split()[0]
        require(jar_hash == row["jarSha256"] and len(jar_hash) == 64,
                f"Контрольная сумма JAR {service} расходится с паспортом JVM.")
        platform = "/".join(item for item in [image["Os"], image["Architecture"], image.get("Variant")] if item)
        artifacts[role] = {"version": expected_version, "imageId": image_id, "jarSha256": jar_hash,
                           "platform": platform}
    require(artifacts["stable"]["jarSha256"] != artifacts["candidate"]["jarSha256"],
            "Стабильная версия и кандидат предъявили одинаковый JAR.")
    return artifacts


def batch_stats(batch):
    return {row["role"]: {key: row[key] for key in ("requests", "httpOk", "compatible")}
            for row in batch["byVersion"]}


def verify_batch(name, batch, candidate_count):
    expected = {"stable": 40 - candidate_count, "candidate": candidate_count}
    require(batch["total"] == 40 and batch["routes"] == expected and batch["excluded"] == 0,
            f"{name}: ожидали {expected}, маршрутизатор измерил {batch['routes']}.")
    stats = batch_stats(batch)
    for role, count in expected.items():
        row = stats[role]
        require(row["requests"] == row["httpOk"] == row["compatible"] == count,
                f"{name}: {role} обслужила {row['requests']} запросов, HTTP 200 — {row['httpOk']}, "
                f"цену прочитал старый клиент — {row['compatible']}.")
        if count:
            fares = {example["fare"] for example in batch["examples"]
                     if example["role"] == role and example["compatible"]}
            require(fares == {"FULL", "HALF"}, f"{name}: для {role} не подтверждены оба тарифа.")
    return stats


def verify_release(base, profile):
    run = api(base, "/api/rollout", {"profile": profile})
    evidence = {"baseline": verify_batch("Контроль", run["baseline"], 0)}
    try:
        require(run["probes"]["candidate"]["ready"], "Кандидат не готов получать запросы.")
        evidence["canary"] = verify_batch("Canary", run["canary"], 8)
        migration = api(base, "/api/migration", {"mode": "expand"})
        checks = ("oldReadOk", "newReadOk", "rollbackReadOk", "rollbackWriteOk",
                  "finalV1ReadOk", "finalV2ReadOk", "preserved")
        evidence["migration"] = {key: migration[key] for key in checks}
        require(all(evidence["migration"].values()), "Совместимость чтения или записи при возврате нарушена.")
    except ReleaseError as error:
        result = api(base, "/api/decision", {"runId": run["runId"], "decision": "rollback"})
        verify_batch("Проверка возврата", result["followup"], 0)
        raise ReleaseError(f"{error} После возврата v1 правильно обслужила 40 из 40 запросов.") from error
    result = api(base, "/api/decision", {"runId": run["runId"], "decision": "promote"})
    require(result["probes"]["candidate"]["ready"], "Кандидат потерял готовность после canary.")
    evidence["promotion"] = verify_batch("Весь трафик", result["followup"], 40)
    return evidence


def clean_project(compose, env, project):
    subprocess.run([*compose, "down", "--timeout", "8", "--volumes"], env=env, check=True)
    for service in ("release-lab", "release-stable", "release-candidate"):
        # These are the disposable project tags. Other tags on the same image remain usable.
        tag = f"{project}-{service}:latest"
        if output("docker", "image", "ls", "-q", tag):
            subprocess.run(["docker", "image", "rm", tag], check=True)


def run(profile, directory):
    token = uuid4().hex
    project = "tfci-" + token
    directory.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="ticketflow-ci-") as temp:
        snapshot_dir = Path(temp) / "src"
        revision = snapshot(snapshot_dir)
        print(f"Ревизия {revision}, профиль {profile}", flush=True)
        compose = ["docker", "compose", "--project-name", project, "-f", str(snapshot_dir / "compose.yaml")]
        env = dict(os.environ, DELIVERY_REVISION=revision, DELIVERY_PORT="0", DELIVERY_ENV="ci")
        with tempfile.TemporaryDirectory(prefix=".staging-", dir=directory) as staging:
            result = Path(staging) / "release"
            try:
                subprocess.run([*compose, "up", "-d", "--build", "--wait", "--wait-timeout", "180"],
                               env=env, check=True)
                address = output(*compose, "port", "release-lab", "8080", env=env)
                host, port = address.rsplit(":", 1)
                require(host == "127.0.0.1" and port.isdecimal() and int(port) > 0,
                        f"Compose не предоставил ожидаемый локальный порт: {address}")
                base = "http://" + address
                identities = verified_artifacts(compose, env, base, revision)
                evidence = verify_release(base, profile)
                candidate = identities["candidate"]
                result.mkdir()
                image_file = result / "candidate.tar"
                subprocess.run(["docker", "image", "save", "-o", str(image_file), candidate["imageId"]], check=True)
                with image_file.open("rb") as image:
                    archive_sha = hashlib.file_digest(image, "sha256").hexdigest()
                manifest = {**candidate, "revision": revision, "profile": profile, "archiveSha256": archive_sha,
                            "evidence": {"identity": identities, **evidence}}
                (result / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                                                      encoding="utf-8")
            finally:
                clean_project(compose, env, project)
            target = directory / f"{revision[:12]}-{token}"
            result.rename(target)
            print(f"Готовый выпуск: {target}", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Проверить зафиксированный выпуск TicketFlow в локальном Docker.")
    parser.add_argument("--profile", choices=("healthy", "regression", "unready"), default="healthy")
    parser.add_argument("--output", type=Path, default=Path("dist"), help="Каталог завершённых выпусков")
    args = parser.parse_args()
    for tool in ("git", "docker"):
        if not shutil.which(tool):
            parser.exit(1, f"Для конвейера требуется {tool}.\n")
    try:
        run(args.profile, args.output.resolve())
    except (ReleaseError, OSError, subprocess.SubprocessError, ValueError, KeyError) as error:
        print(f"Выпуск остановлен. {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
