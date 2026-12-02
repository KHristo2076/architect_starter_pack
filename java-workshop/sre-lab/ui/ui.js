"use strict";

const experiments = {
  trace: {
    title: "Где касса потратила время?",
    premise: "Касса запрашивает бронь TF-104 у внутреннего HTTP-сервиса. Сначала посмотри обычный запрос. Затем добавь ожидание в SQL или поменяй роль и предскажи, какие операции попадут в трассу.",
    label: "Условия чтения брони", field: "mode",
    variants: {normal: "Обычное чтение", slow: "Добавить 120 мс внутри SQL", denied: "Роль без права читать бронь"},
    render: renderTrace,
  },
  event: {
    title: "Сохранится ли след после Kafka?",
    premise: "Обработчик HTTP публикует бронь. Получатель читает запись из Kafka и сохраняет бронь в своей учебной базе. Сравни два запуска. Изменится ли число записанных броней, если убрать заголовок traceparent?",
    label: "Заголовок сообщения", field: "mode",
    variants: {linked: "Передать traceparent", unlinked: "Отправить без traceparent"},
    render: renderEvent,
  },
  slo: {
    title: "Пора ли будить дежурного?",
    premise: "Касса обещает за 500 мс подтвердить бронь или сообщить, что место занято. Обе реакции считаем хорошими, если они корректны и уложились в срок. Выбери профиль последнего часа и проверь одновременно расход бюджета за 30 суток и скорость расхода в двух окнах.",
    label: "Последний час продаж",
    variants: {spike: "Короткий всплеск в конце часа", sustained: "Ошибки продолжаются", recovered: "Касса уже восстановилась", quiet: "Покупателей не было"},
  },
  restore: {
    title: "Какие билеты вернутся из копии?",
    premise: "К десятой минуте покупатели получили пять подтверждений. Стенд воспроизведёт продажи в отдельной базе, уберёт учебный файл и восстановит его из выбранного снимка. Сколько подтверждённых покупок останется сверить по журналу?",
    label: "Какой снимок использовать?", field: "copy",
    variants: {latest: "Свежий · пятая минута", older: "Ранний · начало продаж"},
    render: renderRestore,
  },
};
const get = id => document.getElementById(id);
const variant = get("variant"), goal = get("goal"), run = get("run"), result = get("result"), statusLine = get("status");
let current, revision = 0;

function clearResult() {
  revision++;
  run.disabled = false;
  result.hidden = true;
  result.replaceChildren();
  statusLine.textContent = "";
}

function selectedExperiment() {
  clearResult();
  current = location.hash.slice(1);
  if (!Object.hasOwn(experiments, current)) current = "trace";
  const config = experiments[current];
  for (const link of document.querySelectorAll("nav a")) {
    if (link.hash === "#" + current) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  get("title").textContent = config.title;
  get("premise").textContent = config.premise;
  get("variant-label").textContent = config.label;
  variant.replaceChildren(...Object.entries(config.variants).map(([key, text]) => new Option(text, key)));
  get("goal-field").hidden = current !== "slo";
  run.textContent = current === "slo" ? "Рассчитать по журналу" : "Запустить опыт";
}

get("experiment").addEventListener("submit", async event => {
  event.preventDefault();
  clearResult();
  const request = revision;
  const config = experiments[current];
  const scenario = current;
  run.disabled = true;
  statusLine.textContent = "Собираем результат…";
  try {
    if (scenario === "slo") {
      renderSlo(result, variant.value, Number(goal.value));
    } else {
      const response = await fetch("/api/" + scenario, {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify({[config.field]: variant.value}),
      });
      const data = await response.json();
      if (request !== revision) return;
      if (!response.ok) throw new Error(data.error || "Сервис временно недоступен.");
      config.render(result, data);
    }
    result.hidden = false;
    statusLine.textContent = scenario === "slo" ? "Учебный журнал обработан." : "Опыт завершён.";
  } catch (error) {
    if (request === revision) {
      statusLine.textContent = "Не удалось завершить опыт. " + (error instanceof TypeError || error instanceof SyntaxError
        ? "Проверь соединение со стендом и повтори запуск." : error.message);
    }
  } finally {
    if (request === revision) run.disabled = false;
  }
});
window.addEventListener("hashchange", selectedExperiment);
variant.addEventListener("change", clearResult);
goal.addEventListener("change", clearResult);
selectedExperiment();
