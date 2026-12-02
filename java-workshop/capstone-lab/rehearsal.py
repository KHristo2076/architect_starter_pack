from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.client import RemoteDisconnected
from math import ceil
from time import perf_counter_ns
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4
import json


def http(host, path, method="GET"):
    req = Request("http://" + host + ":8080" + path, method=method,
                  data=b"" if method == "POST" else None)
    try:
        response = urlopen(req, timeout=6)
    except HTTPError as error:
        response = error
    with response:
        body = response.read()
        return response.status, json.loads(body) if body else {}


@contextmanager
def checkout():
    run = str(uuid4())
    path = "/runs/" + run
    code, _ = http("cap-orders", path, "POST")
    if code != 200:
        raise RuntimeError("Не удалось открыть отдельный учебный зал.")
    try:
        yield run, path
    finally:
        http("cap-orders", path, "DELETE")


def snapshot(run, path):
    code, order = http("cap-orders", path)
    bank_code, bank = http("cap-bank", "/charges/" + run)
    if code != 200 or bank_code != 200:
        raise RuntimeError("Не удалось сверить два журнала.")
    return {**order, **bank}


def run_order(mode):
    steps = []
    with checkout() as (run, path):
        def step(label, suffix, at):
            code, answer = http("cap-orders", path + suffix, "POST")
            state = snapshot(run, path)
            steps.append({"label": label, "at": at, "http": code, "state": state["state"],
                          "seatOwner": state["seatOwner"], "charges": state["charges"], "tickets": state["tickets"],
                          "detail": answer.get("detail", "Касса вернула ошибку.")})
            return code

        first = step("Касса удерживает A7", "/hold/A", 0)
        retry = step("Повтор с тем же ключом A", "/hold/A", 0)
        conflict = step("Второй покупатель просит то же A7", "/hold/B", 0)
        owner_after_conflict = steps[-1]["seatOwner"]
        at = 60 if mode == "expired" else 25
        fault = mode if mode in ("lost", "offline") else "normal"
        initial = step("Попытка оплаты", f"/pay?at={at}&fault={fault}", at)
        final_http = step("Повтор оплаты с прежним ключом", "/pay?at=65&fault=normal", 65)
        if mode == "expired":
            step("Освободившееся A7 бронирует покупатель B", "/hold/B?at=66", 66)
            step("Ещё один запрос старого заказа A", "/pay?at=70&fault=normal", 70)
        final = snapshot(run, path)
    target = 0 if mode == "expired" else 1
    expected = {"normal": 200, "lost": 502, "offline": 503, "expired": 409}[mode]
    checks = [
        {"label": "Пока бронь A действует, покупатель B не может забрать A7",
         "ok": first == 201 and retry == 200 and conflict == 409 and owner_after_conflict == "A"},
        {"label": "Первый ответ соответствует условию опыта", "ok": initial == expected},
        {"label": "Оплата и выдача билета сверены по двум хранилищам",
         "ok": final_http == (409 if target == 0 else 200) and final["tickets"] == target
               and final["charges"] == target and final["chargedMinor"] == target * 12500
               and final["state"] == ("EXPIRED" if target == 0 else "PAID")},
    ]
    if mode == "expired":
        checks.append({"label": "Старый заказ не оплатил место нового владельца", "ok": final["seatOwner"] == "B" and final["charges"] == 0})
    return {"mode": mode, "orderId": run, "seat": "A7", "priceMinor": 12500,
            "steps": steps, "final": final, "checks": checks}


def run_load(mode):
    workers = {"one": 1, "four": 4}[mode]
    with checkout() as (_, path):
        if http("cap-orders", path + "/hold/A", "POST")[0] != 201:
            raise RuntimeError("Не удалось подготовить контрольную бронь.")
        def read_once(_):
            started = perf_counter_ns()
            try:
                code, row = http("cap-orders", path)
                ok = code == 200 and row.get("state") == "HELD" and row.get("owner") == "A"
            except (OSError, ValueError, RemoteDisconnected):
                ok = False
            return ok, (perf_counter_ns() - started) / 1_000_000

        start = perf_counter_ns()
        with ThreadPoolExecutor(max_workers=workers) as pool:
            rows = list(pool.map(read_once, range(40)))
        elapsed = (perf_counter_ns() - start) / 1_000_000
    times = sorted(ms for ok, ms in rows)
    success = sum(ok for ok, ms in rows)
    return {"mode": mode, "workers": workers, "requests": len(rows), "ok": success,
            "errors": len(rows) - success, "elapsedMs": round(elapsed, 3),
            "rps": round(len(rows) * 1000 / elapsed, 2), "p50Ms": round(times[ceil(.5*len(times))-1], 3),
            "p95Ms": round(times[ceil(.95*len(times))-1], 3), "maxMs": round(times[-1], 3),
            "samplesMs": [round(ms, 3) for ok, ms in rows]}


