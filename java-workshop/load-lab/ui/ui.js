"use strict";

const el = id => document.getElementById(id);
const scenario = el("scenario");
const afterSlots = el("after-slots");
const descriptions = {
  pool: "В первом прогоне работают два слота. Предскажи, после какого числа слотов пропускная способность перестанет расти при том же входном потоке. Попробуй разные значения и сравни результаты.",
  breaker: "Проследи, как отказ зависимости отразится на времени ответа и числе ошибок. Короткий ответ тоже может быть отказом.",
  profile: "Сними запись работы JVM и сопоставь её с измерениями прогона. По завершении появится файл Java Flight Recorder.",
  k6: "k6 отправит заданную смесь HTTP-запросов в локальную Java-кассу. Задержку и результат видно снаружи, пул и очередь — внутри кассы."
};
const format = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});

function number(value) {
  if (!Number.isFinite(value)) return "нет замера";
  if (value > 0 && value < 0.01) return "< 0,01";
  return format.format(value);
}
function time(value) {
  return Number.isFinite(value) ? number(value) + " мс" : "нет замера";
}
function node(tag, text, cls) {
  const result = document.createElement(tag);
  if (text !== undefined) result.textContent = text;
  if (cls) result.className = cls;
  return result;
}
function metrics(cls, entries) {
  const dl = node("dl", undefined, cls);
  for (const [label, value] of entries) {
    const row = node("div");
    row.append(node("dt", label), node("dd", number(value)));
    dl.append(row);
  }
  return dl;
}
function trialCard(trial, scale) {
  const card = node("article", undefined, "trial");
  card.append(node("h3", trial.name), node("p", "Длительность прогона · " + time(trial.elapsedMs), "time"));
  card.append(metrics("facts", [["Запросы", trial.total], ["Успешные", trial.ok], ["Ошибки", trial.errors]]));
  card.append(node("h4", "Задержка ответа"));
  const bars = node("div", undefined, "percentiles");
  for (const pct of [50, 95, 99]) {
    const value = trial["p" + pct + "Ms"];
    const row = node("div", undefined, "bar");
    const track = node("span", undefined, "track");
    const fill = node("span", undefined, "fill");
    track.setAttribute("aria-hidden", "true");
    fill.style.width = (Number.isFinite(value) && scale > 0 ? 100 * value / scale : 0) + "%";
    track.append(fill);
    row.append(node("span", "p" + pct), track, node("strong", time(value), "bar-value"));
    bars.append(row);
  }
  card.append(bars, node("h4", "Пиковая загрузка"), metrics("peak", [
    ["Занятых слотов", trial.maxActive], ["Запросов в очереди", trial.maxQueued]
  ]));
  return card;
}

function reset() {
  el("slot-field").hidden = scenario.value !== "pool";
  el("description").textContent = descriptions[scenario.value];
  el("status").textContent = "Измерения займут несколько секунд.";
  el("status").classList.remove("problem");
  el("results").hidden = true;
  el("recording").hidden = true;
  el("trials").replaceChildren();
  el("notes").replaceChildren();
}

el("experiment").addEventListener("submit", async event => {
  event.preventDefault();
  reset();
  const selected = scenario.value;
  const payload = {scenario: selected};
  if (selected === "pool") payload.afterSlots = Number(afterSlots.value);
  afterSlots.disabled = true;
  scenario.disabled = true;
  el("run").disabled = true;
  el("status").textContent = "Стенд выполняет опыт и собирает измерения…";
  try {
    const response = await fetch("/api/run", {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Стенд временно недоступен.");
    if (data.scenario !== selected || !data.trials?.length || !Array.isArray(data.notes))
      throw new Error("Получен неполный результат.");
    const delays = data.trials.flatMap(trial => [trial.p50Ms,trial.p95Ms,trial.p99Ms]);
    const scale = Math.max(0, ...delays.filter(Number.isFinite));
    el("notes").replaceChildren(...data.notes.map(note => node("li", note)));
    el("trials").replaceChildren(...data.trials.map(trial => trialCard(trial, scale)));
    el("recording").hidden = !data.recording;
    el("results").hidden = false;
    el("status").textContent = "Опыт завершён. Полосы задержек во всех прогонах показаны в одном масштабе.";
  } catch (error) {
    el("status").classList.add("problem");
    const message = error instanceof TypeError || error instanceof SyntaxError ?
      "Проверь соединение с локальным стендом." : error.message;
    el("status").textContent = "Не удалось завершить опыт. " + message;
  } finally {
    afterSlots.disabled = false;
    scenario.disabled = false;
    el("run").disabled = false;
  }
});
scenario.addEventListener("change", reset);
afterSlots.addEventListener("change", reset);
const requested = location.hash.slice(1);
if (Object.hasOwn(descriptions, requested)) scenario.value = requested;
reset();
