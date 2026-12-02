"use strict";

const scenarios = {
  identity: {
    title: "Какие сборки сейчас отвечают?",
    prompt: "Запроси сведения у двух работающих JVM. Сопоставь версию, ревизию исходников и хеш JAR. По хешу можно проверить, одинаковый ли исполняемый файл доехал до стенда.",
    action: "Опросить обе кассы",
  },
  rollout: {
    title: "Можно ли увеличить долю новой версии?",
    prompt: "Сначала все 40 запросов старого клиента получит действующая версия. Следующие 40 распределятся между двумя кассами. Сравни подтверждения HTTP и ответы, из которых приложение смогло прочитать цену билета.",
    label: "Состояние новой кассы", action: "Начать пробный выпуск",
    options: {regression: "Изменился ответ для льготного билета", healthy: "Совместимый ответ", unready: "Процесс жив, касса ещё не готова"},
  },
  migration: {
    title: "Сможет ли прежняя касса читать обновлённую базу?",
    prompt: "В таблице броней появляется новое имя для цены. Выбери порядок изменения колонок и предскажи, что произойдёт со старыми и новыми заказами при возврате прежней версии приложения.",
    label: "Изменение учебной базы", action: "Проверить возврат версии",
    options: {expand: "Добавить новую колонку и сохранить старую", contract: "Переименовать старую колонку сразу"},
  },
};
const choices = {hold: "Оставить 20%", promote: "Передать 100% новой кассе", rollback: "Вернуть весь поток старой"};
const byId = id => document.getElementById(id);
const variant = byId("variant"), runButton = byId("run"), evidence = byId("evidence"), statusLine = byId("status");
let scenario, serial = 0;

function node(tag, content, cls) {
  const out = document.createElement(tag);
  if (content !== undefined) out.textContent = content;
  if (cls) out.className = cls;
  return out;
}
function section(title, cls = "results") {
  const block = node("article", undefined, cls);
  block.append(node("h2", title));
  return block;
}
function facts(entries) {
  const dl = node("dl", undefined, "facts");
  for (const [label, value] of entries) {
    const row = node("div");
    row.append(node("dt", label), node("dd", value));
    dl.append(row);
  }
  return dl;
}
function details(title, ...elements) {
  const box = node("details");
  box.append(node("summary", title), ...elements);
  return box;
}
function table(caption, headers, rows) {
  const t = node("table"), tr = node("tr"), body = node("tbody");
  for (const header of headers) {
    const cell = node("th", header);
    cell.scope = "col";
    tr.append(cell);
  }
  for (const row of rows) {
    const cells = node("tr");
    row.forEach(value => cells.append(node("td", value)));
    body.append(cells);
  }
  t.append(node("caption", caption), document.createElement("thead"), body);
  t.tHead.append(tr);
  return t;
}
function renderIdentity(data) {
  const grid = node("div", undefined, "grid");
  for (const service of data.services) {
    const card = section(service.role === "stable" ? "Действующая касса" : "Кандидат на выпуск");
    card.append(facts([["Версия", service.version], ["Версия Java", service.javaVersion],
      ["Среда", service.environment], ["Процесс жив", service.live ? "Да" : "Нет"],
      ["Готов к запросам", service.ready ? "Да" : "Нет"]]));
    card.append(node("h3", "Git-ревизия"), node("pre", service.revision === "working-tree" ? "Рабочая копия без привязки к коммиту" : service.revision),
      node("h3", "SHA-256 файла JAR"), node("pre", service.jarSha256));
    grid.append(card);
  }
  evidence.replaceChildren(grid, node("p", "Две учебные версии собраны из одних исходников с разными номерами выпуска. Номер входит в JAR и выбирает поведение кассы. Поэтому у файлов различаются контрольные суммы.", "outcome"));
}
function stage(title, batch) {
  const box = section(title);
  const route = node("div", undefined, "route");
  route.setAttribute("aria-hidden", "true");
  for (const role of ["stable", "candidate"]) {
    const stripe = node("span");
    stripe.style.width = 100 * batch.routes[role] / batch.total + "%";
    route.append(stripe);
  }
  box.append(route, node("p", "Старая касса получила " + batch.routes.stable + " запросов, новая — " + batch.routes.candidate + "."));
  if (batch.excluded) box.append(node("p", "Маршрутизатор перенаправил на готовую кассу " + batch.excluded + " запросов.", "outcome"));
  box.append(table("Что увидел старый клиент", ["Версия", "Запросы", "HTTP 200", "Цена прочитана"],
    batch.byVersion.map(v => [v.version, v.requests, v.httpOk, v.compatible])));
  if (batch.examples.length) {
    const samples = batch.examples.map(v => node("pre", v.version + " · " + v.fare + " · HTTP " + v.status +
      "\n" + (typeof v.body === "string" ? v.body : JSON.stringify(v.body, null, 2)) + "\n" + v.reason));
    box.append(details("Ответы кассы и разбор клиента", ...samples));
  }
  return box;
}
function downloadReport(data, decision, followup, note, identity) {
  const sections = [
    "# Пробный выпуск TicketFlow", "",
    "Условия: " + scenarios.rollout.options[data.profile],
    ...identity.services.map(v => v.role + " · версия " + v.version + " · ревизия " + v.revision + " · SHA-256 JAR " + v.jarSha256),
    "Готовность кандидата перед пробой: " + (data.probes.candidate.ready ? "готов" : "не готов"),
    "Решение: " + choices[decision],
    "Обоснование: " + (note.trim() || "Не заполнено"), "",
    "| Этап | Версия | Запросы | HTTP 200 | Старый клиент прочитал цену |",
    "| --- | --- | ---: | ---: | ---: |",
  ];
  for (const [name, batch] of [["До выпуска", data.baseline], ["Пробный поток", data.canary], ["После решения", followup]]) {
    for (const v of batch.byVersion) sections.push("| " + [name, v.version, v.requests, v.httpOk, v.compatible].join(" | ") + " |");
  }
  sections.push("", "Доля кандидата в плане и в фактическом потоке после решения: " +
    followup.requestedCandidatePercent + "% / " + (100 * followup.routes.candidate / followup.total) + "%.", "");
  const url = URL.createObjectURL(new Blob([sections.join("\n")], {type:"text/markdown;charset=utf-8"}));
  const link = node("a"); link.href = url; link.download = "ticketflow-release.md"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function request(path, body) {
  const options = body === undefined ? {} : {method: "POST", headers: {"Content-Type":"application/json"}, body:JSON.stringify(body)};
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Стенд временно недоступен.");
  return data;
}
function errorText(error) {
  return error instanceof TypeError || error instanceof SyntaxError ? "Проверь соединение со стендом и повтори опыт." : error.message;
}
function renderRollout(data, identity, revision) {
  const grid = node("div", undefined, "grid");
  grid.append(stage("До выпуска", data.baseline), stage("Пробный поток", data.canary));
  const decisionBox = section("Как поступишь с трафиком?", "decision");
  const probes = data.probes.candidate;
  decisionBox.append(node("p", "Проверка процесса новой кассы — " + (probes.live ? "жива" : "не отвечает") +
    ". Проверка готовности — " + (probes.ready ? "готова принимать запросы." : "ещё не готова.")));
  const label = node("label", "Твоё обоснование для отчёта");
  const note = node("textarea"); note.rows = 2; note.maxLength = 1500; label.append(note);
  const actions = node("div", undefined, "actions"), message = node("p");
  message.setAttribute("role", "status");
  for (const [decision, title] of Object.entries(choices)) {
    const button = node("button", title);
    button.addEventListener("click", async () => {
      for (const b of actions.children) b.disabled = true;
      message.textContent = "Отправляем ещё одну партию запросов…";
      try {
        const result = await request("/api/decision", {runId: data.runId, decision});
        if (serial !== revision) return;
        actions.remove();
        message.textContent = "Выбрано действие «" + title + "».";
        const observed = stage("После твоего решения", result.followup);
        const batch = result.followup;
        let finding = "Старый клиент прочитал " + batch.compatible + " цен из " + batch.total + ".";
        if (batch.httpOk > batch.compatible)
          finding += " В " + (batch.httpOk - batch.compatible) + " ответах HTTP 200 контракт цены нарушен.";
        if (batch.routes.candidate === 0)
          finding += " В этой партии кандидат не обработал ни одного запроса. О его совместимости эта партия ничего не говорит.";
        observed.append(node("p", finding, "outcome"));
        const save = node("button", "Скачать отчёт о выпуске");
        save.addEventListener("click", () => downloadReport(data, decision, result.followup, note.value, identity));
        observed.append(save);
        evidence.append(observed);
      } catch (error) {
        if (serial !== revision) return;
        message.textContent = errorText(error);
        for (const b of actions.children) b.disabled = false;
      }
    });
    actions.append(button);
  }
  decisionBox.append(label, actions, message);
  evidence.replaceChildren(grid, decisionBox);
}
function renderMigration(data) {
  const block = section("Что произошло с бронями");
  const rows = data.after.map(r => [r.booking, r.priceMinor]);
  block.append(facts([["Старая версия читает после миграции", data.oldReadOk ? "Да" : "Нет"],
    ["Новая версия читает после миграции", data.newReadOk ? "Да" : "Нет"],
    ["Старая версия записала бронь после возврата", data.rollbackWriteOk ? "Да" : "Нет"],
    ["Возврат приложения прошёл проверку", data.rollbackOk ? "Да" : "Нет"],
    ["Контрольные данные сохранены", data.preserved ? "Да" : "Нет"]]));
  const timeline = node("ol", undefined, "steps");
  for (const step of data.steps) {
    const li = node("li");
    li.append(node("strong", step.name), node("span", step.ok ? " · пройдено" : " · не пройдено", "step-result"), node("p", step.detail));
    timeline.append(li);
  }
  block.append(node("h3", "Хронология"), timeline, node("p", "Колонки в конце опыта: " + data.columns.join(", ") + "."),
    table("Данные в базе после проверки", ["Бронь", "Цена, коп."], rows));
  evidence.replaceChildren(block);
}
function clear() {
  serial++;
  evidence.hidden = true;
  evidence.replaceChildren();
  statusLine.textContent = "";
  runButton.disabled = false;
}
function navigate() {
  clear();
  scenario = location.hash.slice(1);
  if (!Object.hasOwn(scenarios, scenario)) scenario = "identity";
  const config = scenarios[scenario];
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + scenario) link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  byId("heading").textContent = config.title;
  byId("prompt").textContent = config.prompt;
  byId("choice").hidden = !config.options;
  byId("variant-label").textContent = config.label || "";
  variant.replaceChildren(...Object.entries(config.options || {}).map(([value,label]) => new Option(label,value)));
  runButton.textContent = config.action;
}
byId("controls").addEventListener("submit", async e => {
  e.preventDefault(); clear();
  const revision = serial, current = scenario;
  runButton.disabled = true; statusLine.textContent = "Стенд выполняет проверку…";
  try {
    if (current === "rollout") {
      const [data, identity] = await Promise.all([request("/api/rollout", {profile:variant.value}), request("/api/identity")]);
      if (serial !== revision) return;
      renderRollout(data, identity, revision);
    } else {
      const data = current === "identity" ? await request("/api/identity") : await request("/api/migration", {mode:variant.value});
      if (serial !== revision) return;
      if (current === "identity") renderIdentity(data); else renderMigration(data);
    }
    statusLine.textContent = current === "rollout" ? "Пробная партия завершена. Выбери следующий шаг." : "Проверка завершена.";
    evidence.hidden = false;
  } catch (error) {
    if (serial === revision) statusLine.textContent = errorText(error);
  } finally {
    if (serial === revision) runButton.disabled = false;
  }
});
variant.addEventListener("change", clear);
window.addEventListener("hashchange", navigate);
navigate();
