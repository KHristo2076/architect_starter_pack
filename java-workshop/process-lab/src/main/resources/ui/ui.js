"use strict";

const byId = id => document.getElementById(id);
const scenario = byId("scenario");
const statusLine = byId("status");
const replay = byId("replay");
const descriptions = {
  paid: "Банк подтверждает нужную сумму, пока место ещё забронировано. Какой узел проверит сумму перед выдачей?",
  timeout: "Переведём часы движка на 11 минут вперёд. Что случится с задачей, которая ждёт оплату?",
  "wrong-amount": "Заказ найден, но сумма подтверждения отличается от цены билета. Проследи, куда направит процесс проверка суммы.",
  "wrong-order": "Банк присылает оплату с другим номером заказа. Сможет ли процесс продолжить работу?",
  duplicate: "Банк дважды сообщает об одной оплате. Проверь, сколько заданий на выдачу пройдёт обработчик.",
  redelivery: "Первая попытка успевает выдать билет. До подтверждения задания обработчик останавливается. Сравни число активаций и билетов."
};
const outcomes = {
  issued: "Билет выдан.",
  refunded: "Оплата возвращена.",
  expired: "Время брони истекло, место освобождено.",
  awaitPayment: "Процесс остался в ожидании оплаты своего заказа."
};
let viewer;
let canvas;
let registry;
let marker;
let trace;
let index = 0;

function removeMarker() {
  if (marker) canvas.removeMarker(marker, "trace-current");
  marker = null;
}

function markStep() {
  if (!canvas) return;
  removeMarker();
  const element = trace && registry.get(trace.steps[index].elementId);
  if (!element || element === canvas.getRootElement()) return;
  marker = element.id;
  canvas.addMarker(marker, "trace-current");
  if (byId("diagram").clientWidth < 560 && canvas.zoom() < 0.95) canvas.zoom(0.95);
  canvas.scrollToElement(element, { top: 28, bottom: 60, left: 28, right: 28 });
}

async function loadDiagram() {
  const hint = byId("diagram-status");
  try {
    const response = await fetch("/booking.bpmn");
    if (!response.ok) throw new Error();
    viewer = new BpmnJS({container: "#diagram"});
    await viewer.importXML(await response.text());
    canvas = viewer.get("canvas");
    registry = viewer.get("elementRegistry");
    canvas.zoom("fit-viewport", "auto");
    hint.hidden = true;
    for (const id of ["fit", "larger", "smaller"]) byId(id).disabled = false;
    markStep();
  } catch {
    hint.textContent = "Схема недоступна. Ход процесса можно прочитать по шагам после запуска.";
  }
}

function showStep(position) {
  index = position;
  const step = trace.steps[index];
  byId("counter").textContent = "Шаг " + (index + 1) + " из " + trace.steps.length;
  byId("step-title").textContent = step.title;
  byId("step-detail").textContent = step.detail;
  byId("step-id").textContent = step.elementId;
  byId("prev").disabled = index === 0;
  byId("next").disabled = index === trace.steps.length - 1;
  markStep();
}

function clearRun() {
  removeMarker();
  trace = null;
  replay.hidden = true;
  replay.querySelector("details").open = false;
  byId("description").textContent = descriptions[scenario.value];
  statusLine.classList.remove("problem");
  statusLine.textContent = "Каждый запуск создаёт отдельный учебный экземпляр.";
  if (canvas) canvas.zoom("fit-viewport", "auto");
}

byId("experiment").addEventListener("submit", async event => {
  event.preventDefault();
  clearRun();
  const selected = scenario.value;
  byId("run").disabled = true;
  scenario.disabled = true;
  statusLine.textContent = "Движок выполняет сценарий…";
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({scenario: selected})
    });
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || "Движок не вернул результат.");
    if (!data.steps?.length) throw new Error("В ответе нет шагов процесса.");
    trace = data;
    byId("outcome").textContent = outcomes[data.end] || data.end;
    for (const key of ["tickets", "refunds", "released", "attempts"]) byId(key).textContent = data[key];
    byId("context").textContent = "Версия модели " + data.version + " · Экземпляр " + data.instanceKey;
    replay.hidden = false;
    showStep(0);
    statusLine.textContent = "Прогон готов. Перелистывай шаги под схемой.";
  } catch (error) {
    statusLine.classList.add("problem");
    statusLine.textContent = "Не удалось выполнить опыт. " + (error instanceof TypeError ? "Проверь соединение со стендом и попробуй ещё раз." : error.message);
  } finally {
    byId("run").disabled = false;
    scenario.disabled = false;
  }
});

scenario.addEventListener("change", clearRun);
byId("prev").addEventListener("click", () => showStep(index - 1));
byId("next").addEventListener("click", () => showStep(index + 1));
byId("fit").addEventListener("click", () => canvas.zoom("fit-viewport", "auto"));
byId("larger").addEventListener("click", () => canvas.zoom(Math.min(3, canvas.zoom() * 1.25)));
byId("smaller").addEventListener("click", () => canvas.zoom(Math.max(0.2, canvas.zoom() / 1.25)));
clearRun();
loadDiagram();
