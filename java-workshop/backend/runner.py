"""Compile one exercise and run each input in a fresh directory as an unprivileged user."""
import json
import os
from pathlib import Path
import resource
import secrets
import signal
import socketserver
import subprocess
import sys
import tempfile
import time
import traceback


SOCKET = "/ipc/grader.sock"
JDK = "/opt/java/openjdk/bin/"
COMPILER_UID = 2001
STUDENT_UID = 2002
JUNIT = "/opt/workshop/junit.jar"
OUTPUT_LIMIT = 16384
VM_FLAGS = ["-Xmx72m", "-Xss512k", "-XX:+UseSerialGC", "-XX:ActiveProcessorCount=1",
            "-XX:MaxMetaspaceSize=72m", "-XX:ReservedCodeCacheSize=32m", "-XX:-UsePerfData",
            "-XX:+DisableAttachMechanism", "-XX:+ExitOnOutOfMemoryError", "-Dfile.encoding=UTF-8"]


def limits():
    resource.setrlimit(resource.RLIMIT_FSIZE, (2 * 1024 * 1024,) * 2)
    resource.setrlimit(resource.RLIMIT_NOFILE, (64, 64))
    resource.setrlimit(resource.RLIMIT_NPROC, (48, 48))
    resource.setrlimit(resource.RLIMIT_CPU, (8, 8))
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))


def stop_children(uid):
    # A JVM may start other processes. Reap any surviving processes belonging to this job.
    for _ in range(3):
        found = False
        for proc in Path("/proc").iterdir():
            if not proc.name.isdecimal():
                continue
            try:
                if proc.stat().st_uid == uid:
                    os.kill(int(proc.name), signal.SIGKILL)
                    found = True
            except ProcessLookupError:
                pass
            except FileNotFoundError:
                pass
        if not found:
            return
        time.sleep(0.01)


def invoke(command, cwd, uid, stdin, timeout):
    with tempfile.TemporaryFile() as output, tempfile.TemporaryFile() as errors:
        process = subprocess.Popen(
            command, cwd=cwd, stdin=subprocess.PIPE, stdout=output, stderr=errors,
            user=uid, group=uid, extra_groups=[], start_new_session=True, preexec_fn=limits,
            env={"PATH": "/opt/java/openjdk/bin:/usr/bin:/bin", "HOME": str(cwd), "LANG": "C.UTF-8",
                 "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1"}
        )
        try:
            process.communicate(stdin.encode(), timeout=timeout)
            status = "ok" if process.returncode == 0 else "error"
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
            status = "timeout"
        finally:
            stop_children(uid)
        output.seek(0)
        errors.seek(0)
        stdout = output.read(OUTPUT_LIMIT + 1)
        stderr = errors.read(OUTPUT_LIMIT + 1)
        if max(len(stdout), len(stderr)) > OUTPUT_LIMIT:
            status = "overflow"
        return {"status": status, "returncode": process.returncode, "stdout": stdout[:OUTPUT_LIMIT].decode(errors="replace"),
                "stderr": stderr[:OUTPUT_LIMIT].decode(errors="replace")}


def classes_dir(job):
    job.chmod(0o711)
    classes = job / "classes"
    classes.mkdir(mode=0o755)
    os.chown(classes, COMPILER_UID, COMPILER_UID)
    return classes


def compile_java(classes, files, options=()):
    return invoke([JDK + "javac", *["-J" + f for f in VM_FLAGS], "-J-Djava.io.tmpdir=" + str(classes),
                   "-proc:none", "-encoding", "UTF-8", "--release", "21", *options, *files],
                  classes, COMPILER_UID, "", 8)


def grade(code, inputs):
    with tempfile.TemporaryDirectory(prefix="lesson-") as tmp:
        job = Path(tmp)
        classes = classes_dir(job)
        source = classes / "Main.java"
        source.write_text(code, encoding="utf-8")
        compilation = compile_java(classes, ["Main.java"])
        runs = []
        if compilation["status"] == "ok":
            for value in inputs:
                with tempfile.TemporaryDirectory(dir=job, prefix="case-") as folder:
                    os.chown(folder, STUDENT_UID, STUDENT_UID)
                    runs.append(invoke([JDK + "java", *VM_FLAGS, "-Djava.io.tmpdir=" + folder,
                                        "-cp", str(classes), "Main"], Path(folder), STUDENT_UID, value, 2.5))
        return {"compile": compilation, "runs": runs}


def run_python(code, inputs, project=False, check=False):
    runs = []
    for value in inputs:
        with tempfile.TemporaryDirectory(prefix="python-") as folder:
            work = Path(folder)
            source = work / ("workbench.py" if project else "main.py")
            source.write_text(code, encoding="utf-8")
            if project:
                for name in ("events.csv", "events.jsonl"):
                    (work / name).write_bytes((Path("/opt/ai") / name).read_bytes())
            os.chown(work, STUDENT_UID, STUDENT_UID)
            if project and check:
                command = [sys.executable, "-I", "/opt/ai/check_workbench.py"]
            else:
                command = [sys.executable, "-I", str(source)]
                if project:
                    command.extend([value.strip() or "events.csv", "--seed", "42"])
            runs.append(invoke(command, work, STUDENT_UID, value, 10 if project and check else 2.5))
    return {"runs": runs}


def run_python_workspace(job):
    with tempfile.TemporaryDirectory(prefix="python-workspace-") as folder:
        home = Path(folder)
        os.chown(home, STUDENT_UID, STUDENT_UID)
        mode = job["mode"]
        args = [sys.executable, "-I", "/app/python_workspace.py", mode]
        if mode == "notebook":
            # The student can open the same sample files as in the course project.
            for name in ("events.csv", "events.jsonl"):
                (home / name).write_bytes((Path("/opt/ai") / name).read_bytes())
            notebook = home / ".cells.json"
            notebook.write_text(json.dumps(job["cells"], ensure_ascii=False), encoding="utf-8")
            return invoke([*args, str(notebook)], home, STUDENT_UID, "", 5)

        cwd = home / job["cwd"]
        cwd.mkdir(parents=True, exist_ok=True)
        for name, content in job["files"].items():
            path = home / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
        for directory in home.rglob("*"):
            os.chown(directory, STUDENT_UID, STUDENT_UID)
        script = home / job["script"]
        return invoke([*args, str(script), *job["args"]], cwd, STUDENT_UID, job["stdin"], 5)


def junit_variant(code, subject, classpath):
    with tempfile.TemporaryDirectory(prefix="suite-") as tmp:
        job = Path(tmp)
        classes = classes_dir(job)
        (classes / "TicketOfficeTest.java").write_text(code, encoding="utf-8")
        (classes / "TicketOffice.java").write_text(subject, encoding="utf-8")
        compiled = compile_java(classes, ["TicketOffice.java", "TicketOfficeTest.java"], ["-cp", classpath])
        if compiled["status"] != "ok":
            return {"state": "compile", "compiler": compiled}
        (classes / "TicketOffice.java").unlink()
        (classes / "TicketOfficeTest.java").unlink()
        cwd = job / "run"
        cwd.mkdir(mode=0o700)
        os.chown(cwd, STUDENT_UID, STUDENT_UID)
        token = secrets.token_hex(24)
        command = [JDK + "java", *VM_FLAGS, "-ea", "-Djava.io.tmpdir=" + str(cwd),
                   "-cp", f"/opt/workshop:{classpath}:{classes}", "workshop.JupiterRun"]
        run = invoke(command, cwd, STUDENT_UID, token + "\n", 4)
        if run["status"] != "ok":
            return {"state": run["status"], "output": (run["stderr"] + run["stdout"])[:4000]}
        text, marker, counts = run["stderr"].rpartition("\n" + token + " ")
        fields = counts.split()
        if not marker or len(fields) != 6 or not all(v.isdecimal() for v in fields):
            return {"state": "incomplete", "output": run["stdout"][:4000]}
        passed, failed, assertions, broken, aborted, skipped = map(int, fields)
        if broken or aborted or skipped:
            state = "incomplete"
        elif failed:
            state = "failure" if failed == assertions else "error"
        else:
            state = "pass" if passed else "empty"
        return {"state": state, "passedTests": passed, "failedTests": failed,
                "skipped": skipped, "aborted": aborted, "broken": broken,
                "output": (text + run["stdout"])[:4000]}


def grade_junit(code, subject, mutants, spring_mvc=False):
    classpath = JUNIT + (":/opt/workshop/spring/*" if spring_mvc else "")
    baseline = junit_variant(code, subject, classpath)
    variants = []
    if baseline["state"] == "pass":
        for mutant in mutants:
            # Only the verdict leaves the runner for private implementations.
            variants.append(junit_variant(code, mutant, classpath)["state"])
    return {"baseline": baseline, "variants": variants}


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        try:
            self.request.settimeout(4)
            request = json.loads(self.rfile.readline(512 * 1024))
            if request.get("mode") == "python":
                response = run_python(request["code"], request["inputs"], request.get("project"), request.get("check"))
            elif request.get("mode") in {"notebook", "terminal"}:
                response = run_python_workspace(request)
            elif request.get("mode") == "junit":
                response = grade_junit(request["code"], request["subject"], request.get("mutants", []), request.get("springMvc") is True)
            else:
                response = grade(request["code"], request["inputs"])
        except Exception:
            traceback.print_exc()
            response = {"error": "Контейнер проверки не смог выполнить задание."}
        try:
            self.wfile.write(json.dumps(response, ensure_ascii=False).encode() + b"\n")
        except (BrokenPipeError, ConnectionResetError):
            pass


if __name__ == "__main__":
    os.umask(0o022)
    os.chown("/ipc", 0, 1010)
    os.chmod("/ipc", 0o750)
    Path(SOCKET).unlink(missing_ok=True)
    with socketserver.UnixStreamServer(SOCKET, Handler) as server:
        os.chown(SOCKET, 0, 1010)
        os.chmod(SOCKET, 0o660)
        server.serve_forever()
