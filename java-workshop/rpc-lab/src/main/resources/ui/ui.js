"use strict";
const el = id => document.getElementById(id);
const form = document.querySelector("form");
const presets = {
  rest: "Браузер делает GET /quotes/{seat}. Касса читает ту же цену из Pricing и возвращает JSON. Сравни тело ответа и статус с опытом unary.",
  quote: "Сравни цены A1 и B2. Выбери Z9, чтобы увидеть статус для отсутствующего места.",
  deadline: "Серверу нужно 600 мс. Сначала оставь бюджет 160 мс, затем увеличь его до 1500 мс и повтори.",
  legacy: "Pricing отправит цену с валютой. Парсер v1 покажет известные поля и номер неизвестного. Парсер v2 прочитает пересланные байты.",
  stream: "Один серверный поток передаст три учебных снимка зала с интервалом примерно 240 мс. Попробуй ограничить дедлайн.",
  retry: "Сервер сохранит фиксацию цены и вернёт UNAVAILABLE вместо подтверждения. Касса повторит ту же команду с прежним ключом. Каждый новый запуск начинает отдельный опыт."
};
function preset(mode) {
  el("mode").value = mode;
  el("guide").textContent = presets[mode];
  el("budget-field").hidden = mode === "rest";
  el("seat-field").hidden = mode === "stream";
  el("delay-field").hidden = !["quote","deadline","legacy"].includes(mode);
  el("delay").disabled = el("delay-field").hidden;
  el("deadline").value = mode === "deadline" ? 160 : 3000;
  el("delay").value = mode === "deadline" ? 600 : 0;
  el("seat").value = "A1";
}
function fromHash() {
  const name = location.hash.slice(1);
  preset(Object.hasOwn(presets, name) ? name : "quote");
}
el("mode").onchange = () => preset(el("mode").value);
window.addEventListener("hashchange",fromHash);
fromHash();

function append(line) {
  const event = JSON.parse(line);
  const item = document.createElement("li");
  const title = document.createElement("strong");
  title.textContent = event.ms + " мс · " + event.stage;
  const detail = document.createElement("pre");
  detail.textContent = JSON.stringify(event.value,null,2);
  item.append(title,detail);
  el("log").append(item);
  if (event.stage === "Статус RPC") el("status").textContent = "Итог gRPC · " + event.value.code;
}
form.onsubmit = async event => {
  event.preventDefault();
  const mode = el("mode").value;
  const args = new URLSearchParams({mode: mode === "deadline" ? "quote" : mode,
    delay: el("delay").value, deadline: el("deadline").value, seat: el("seat").value});
  el("log").replaceChildren();
  form.querySelector("button").disabled = true;
  el("status").textContent = "Идёт вызов…";
  try {
    if (mode === "rest") {
      const start = performance.now();
      const response = await fetch("/quotes/" + encodeURIComponent(el("seat").value));
      const body = await response.text();
      append(JSON.stringify({ms: Math.round(performance.now()-start), stage: "Ответ REST",
        value: {http: response.status, json_bytes: new TextEncoder().encode(body).length, body: JSON.parse(body)}}));
      el("status").textContent = "Итог HTTP · " + response.status;
      return;
    }
    const response = await fetch("/experiment?" + args, {method: "POST"});
    if (!response.ok) throw Error("HTTP " + response.status);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      pending += value;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) if (line) append(line);
    }
    if (pending) append(pending);
    if (!el("status").textContent.startsWith("Итог")) throw Error("поток закрылся до итогового статуса");
  } catch (error) {
    el("status").textContent = "Связь с кассой прервалась: " + error.message;
  } finally { form.querySelector("button").disabled = false; }
};
