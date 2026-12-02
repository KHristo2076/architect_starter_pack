"use strict";

function mountArchitectureModel(panel, model) {
  if (model === "demand") {
    panel.innerHTML = `<h3>Открытие продаж</h3>
      <p>100 000 посетителей. Каждый делает три запроса. Для расчёта распределим их равномерно по выбранному окну.</p>
      <label>За сколько минут пришли посетители?
        <input type="range" min="1" max="60" value="10" aria-label="Длительность окна в минутах">
      </label><output aria-live="polite"></output>`;
    const slider = panel.querySelector("input");
    const format = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 1});
    function update() {
      const seconds = Number(slider.value) * 60;
      panel.querySelector("output").textContent =
        `${slider.value} мин · 300 000 запросов / ${format.format(seconds)} с ≈ ${format.format(300000 / seconds)} запросов/с`;
    }
    slider.oninput = update;
    update();
    return;
  }
  panel.innerHTML = `<h3>Граница TicketFlow при покупке билета</h3>
    <div class="model-toggle"><button type="button" class="btn secondary" data-view="context">Контекст</button>
    <button type="button" class="btn secondary" data-view="container">Контейнеры</button></div>
    <figure class="c4-view" aria-live="polite"></figure>`;
  const figure = panel.querySelector("figure");
  const person = '<div class="c4-node c4-external"><small>Человек</small><strong>Покупатель</strong></div>';
  const provider = '<div class="c4-node c4-external"><small>Внешняя система</small><strong>Платёжный провайдер</strong></div>';
  function show(view) {
    for (const button of panel.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String(button.dataset.view === view));
    if (view === "context") {
      figure.innerHTML = person + '<div class="c4-edge">↓ выбирает и оплачивает билет</div><div class="c4-node"><small>Наша система</small><strong>TicketFlow</strong></div><div class="c4-edge">↓ передаёт запрос оплаты</div>' + provider +
        '<figcaption>Контекст · граница ответственности между покупателем, кассой и провайдером.</figcaption>';
    } else {
      figure.innerHTML = person + '<div class="c4-edge">↓ работает с кассой по HTTPS</div><div class="c4-branches"><div class="c4-boundary"><b>TicketFlow</b><div class="c4-node"><small>Приложение · Java / Spring Boot</small><strong>Веб-касса</strong></div><div class="c4-edge">↓ читает и сохраняет брони по JDBC</div><div class="c4-node c4-store"><small>Хранилище · PostgreSQL</small><strong>База кассы</strong></div></div><div class="c4-payment"><div class="c4-edge">Веб-касса → оплата по HTTPS</div>' + provider + '</div></div>' +
        '<figcaption>Контейнеры · веб-касса обращается и к базе, и к провайдеру. Модули каталога, билетов и оплат находятся в одном процессе Java.</figcaption>';
    }
  }
  for (const button of panel.querySelectorAll("button"))
    button.onclick = () => show(button.dataset.view);
  show("context");
}

function exportArchitectureDecision(lesson, selects, note) {
  const sections = lesson.cases.map((field, i) => {
    const value = selects[i].value;
    return "## " + field.label + "\n\n" + (value === "" ? "Пока не выбрано" : field.options[Number(value)]);
  });
  const documentText = ["# ADR · " + (lesson.adr.title || "Граница каталога TicketFlow"), "Статус — предложено", "## Контекст\n\n" + lesson.adr.context,
    ...sections, "## Обоснование\n\n" + (note.trim() || "Пока не заполнено")].join("\n\n") + "\n";
  const url = URL.createObjectURL(new Blob([documentText], {type: "text/markdown;charset=utf-8"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = lesson.adr.filename || "ticketflow-catalog-adr.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
