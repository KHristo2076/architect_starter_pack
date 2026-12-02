"use strict";

const el = id => document.getElementById(id);
const selector = el("scenario");
const descriptions = {
  cache: "Пять покупателей подряд открывают одну карточку. Сколько раз каталог обратится к основной базе?",
  stale: "Первый покупатель забирает билет. Узнай, что увидит второй в сохранённой карточке и какой остаток проверит касса.",
  replica: "Приостановим применение изменений на реплике. Сравни чтение сразу после покупки и после того, как реплика догонит основную базу.",
  pruning: "Сравни два запроса к истории продаж. Посмотри в EXPLAIN, какие секции PostgreSQL читает, когда указана дата."
};
const stores = ["cache", "primary", "standby"];
const initial = Object.fromEntries(stores.map(key => [key, el("value-" + key).textContent]));
let steps = [];
let position = 0;

function showStore(key, value, isSource) {
  const card = el("card-" + key);
  card.classList.toggle("is-source", isSource);
  card.querySelector(".active-label").hidden = !isSource;
  el("value-" + key).textContent = value ?? "Нет показания для этого шага.";
}

function showStep(index) {
  position = index;
  const step = steps[index];
  for (const key of stores) showStore(key, step[key], step.source === key);
  el("counter").textContent = "Шаг " + (index + 1) + " из " + steps.length;
  el("step-title").textContent = step.title;
  el("step-detail").textContent = step.detail;
  el("prev").disabled = index === 0;
  el("next").disabled = index === steps.length - 1;
  el("summary").hidden = index < steps.length - 1;
}

function reset() {
  steps = [];
  for (const key of stores) showStore(key, initial[key], false);
  for (const id of ["counter", "summary", "trace", "plan"]) el(id).hidden = true;
  el("plan").open = false;
  el("description").textContent = descriptions[selector.value];
  el("status").textContent = "Каждый запуск начинает отдельный опыт.";
  el("status").classList.remove("problem");
}

el("experiment").addEventListener("submit", async event => {
  event.preventDefault();
  reset();
  const scenario = selector.value;
  selector.disabled = true;
  el("run").disabled = true;
  el("status").textContent = "Выполняем опыт…";
  try {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({scenario})
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Стенд временно недоступен.");
    if (!data.steps?.length || data.scenario !== scenario || !data.metrics)
      throw new Error("Стенд вернул неполный результат.");
    steps = data.steps;
    for (const key of ["reads", "hits", "attempts", "sold"]) el(key).textContent = data.metrics[key];
    el("plan-text").textContent = data.plan || "";
    el("plan").hidden = !data.plan;
    el("counter").hidden = false;
    el("trace").hidden = false;
    showStep(0);
    el("status").textContent = "Опыт выполнен. Перелистывай шаги и сравнивай показания.";
  } catch (error) {
    el("status").classList.add("problem");
    el("status").textContent = "Не удалось выполнить опыт. " +
      (error instanceof TypeError || error instanceof SyntaxError ? "Проверь соединение со стендом и повтори запуск." : error.message);
  } finally {
    selector.disabled = false;
    el("run").disabled = false;
  }
});

selector.addEventListener("change", reset);
el("prev").addEventListener("click", () => showStep(position - 1));
el("next").addEventListener("click", () => showStep(position + 1));
const requested = location.hash.slice(1);
if (Object.hasOwn(descriptions, requested)) selector.value = requested;
reset();
