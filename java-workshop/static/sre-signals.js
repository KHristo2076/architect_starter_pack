"use strict";

function mountSreSignals(panel) {
  panel.classList.add("sre-signals");

  const traceId = "f81ade4b6c974210be6c59a217b034ff";
  const requestMs = 900;
  const minutes = [
    {time: "17:58", p95: 120},
    {time: "17:59", p95: 180},
    {time: "18:00", p95: 900},
  ];
  const spans = [
    {label: "HTTP-запрос целиком", start: 0, end: requestMs, kind: "total"},
    {label: "Ожидание соединения", start: 20, end: 820, kind: "wait"},
    {label: "SQL-запрос", start: 820, end: 860, kind: "sql"},
  ];
  const bars = minutes.map(({time, p95}) => `
    <li class="sre-minute">
      <span>${time}</span><span class="sre-track" aria-hidden="true"><i style="width:${p95 / 10}%"></i></span>
      <strong>${p95} мс</strong>
    </li>`).join("");
  const waterfall = spans.map(({label, start, end, kind}) => `
    <li class="sre-span sre-span-${kind}">
      <div><strong>${label}</strong><span>${start}–${end} мс</span></div>
      <span class="sre-track" aria-hidden="true"><i style="margin-left:${100 * start / requestMs}%;width:${100 * (end - start) / requestMs}%"></i></span>
    </li>`).join("");
  const log = JSON.stringify({
    time: "18:00:12.900",
    trace_id: traceId,
    event: "booking.confirmed",
    http_status: 201,
    duration_ms: requestMs,
  }, null, 2);

  panel.innerHTML = `<h3>Где бронь провела большую часть своих 900 мс?</h3>
    <p>Учебный пример. В 18:00 касса замедлилась. Посмотри на эту минуту с трёх сторон.</p>
    <div class="model-toggle" role="group" aria-label="Источник наблюдения">
      <button type="button" class="btn secondary" data-view="metric" aria-pressed="true">Метрика</button>
      <button type="button" class="btn secondary" data-view="trace" aria-pressed="false">Трасса</button>
      <button type="button" class="btn secondary" data-view="log" aria-pressed="false">Журнал</button>
    </div>
    <div aria-live="polite" aria-atomic="true" class="sre-evidence">
      <section data-evidence="metric">
        <h4>Сколько ждали покупатели</h4>
        <p>Каждая полоса показывает p95 успешных броней за одну минуту. Полная шкала — 1 секунда.</p>
        <ul class="sre-bars">${bars}</ul>
        <p>С 18:00 до 18:01 касса приняла 600 попыток. Успешных броней было 570, ещё 30 попыток закончились техническим отказом. Открой трассу одной из 570 успешных броней.</p>
      </section>
      <section data-evidence="trace" hidden>
        <h4>Как прошли 900 мс одной брони</h4>
        <p>Запрос начался в 18:00:12.000. Интервалы отсчитываются от его начала.</p>
        <ul class="sre-bars">${waterfall}</ul>
        <p>Из 900 мс касса 800 мс ждала соединение и 40 мс выполняла SQL. Ещё 60 мс заняли остальные действия. В журнале можно проверить исход этой брони по идентификатору трассы.</p>
        <code class="sre-id">trace_id = ${traceId}</code>
      </section>
      <section data-evidence="log" hidden>
        <h4>Чем закончилась бронь</h4>
        <pre class="sre-record"><code>${log}</code></pre>
        <p>В 18:00:12.900 касса записала подтверждение и ответила HTTP 201. Идентификатор trace_id совпадает с трассой. Этой записи достаточно, чтобы связать исход брони с ожиданием соединения.</p>
      </section>
    </div>`;
  const buttons = panel.querySelectorAll("[data-view]");
  const evidence = panel.querySelectorAll("[data-evidence]");
  for (const button of buttons) {
    button.onclick = () => {
      for (const candidate of buttons)
        candidate.setAttribute("aria-pressed", String(candidate === button));
      for (const view of evidence)
        view.hidden = view.dataset.evidence !== button.dataset.view;
    };
  }
}
