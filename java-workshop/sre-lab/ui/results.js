(() => {
  const decimal = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 });
  const rubles = new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB" });

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function metrics(items) {
    const list = el("dl", undefined, "metrics");
    for (const [label, value, tone] of items) {
      const item = el("div");
      item.append(el("dt", label), el("dd", value, tone));
      list.append(item);
    }
    return list;
  }

  function disclosure(label, ...children) {
    const details = el("details");
    details.append(el("summary", label), ...children);
    return details;
  }

  function snippet(text) {
    const pre = el("pre");
    pre.append(el("code", text));
    return pre;
  }

  function ms(value) {
    return decimal.format(value) + " мс";
  }

  function auditViewer(records) {
    const section = el("section");
    section.append(el("h3", "Журнал этого запроса"));
    const label = el("label", "Показать события ");
    const filter = el("select");
    const eventNames = {
      "access.checked": "Проверка доступа",
      "booking.read": "Чтение брони",
      "request.finished": "Ответ кассы",
    };
    const all = el("option", "Все события");
    all.value = "";
    filter.append(all);
    for (const event of new Set(records.map(row => row.event))) {
      const option = el("option", eventNames[event] || event);
      option.value = event;
      filter.append(option);
    }
    label.append(filter);
    const count = el("p");
    count.setAttribute("aria-live", "polite");
    const output = el("div");
    function showSelection() {
      const rows = records.filter(row => !filter.value || row.event === filter.value);
      count.textContent = "Записей в подборке — " + rows.length;
      output.replaceChildren(...rows.map(row => snippet(JSON.stringify(row, null, 2))));
    }
    filter.addEventListener("change", showSelection);
    showSelection();
    section.append(label, count, output);
    return section;
  }

  function renderTrace(container, data) {
    const { spans, logs, durationMs } = data;
    const sql = spans.find(s => s.name === "SELECT bookings");
    let observation = "Доступ проверен. Сверь длительность SELECT со временем, которое занял весь запрос.";
    if (data.httpStatus === 403) {
      observation = "Сервис бронирования проверил роль и вернул 403. Цепочка обрывается перед SQL. В журнале выбери «Проверка доступа» и найди решение deny.";
    } else if (data.injectedMs > 0 && sql) {
      observation = "Внутри SELECT стенд добавил ожидание " + ms(data.injectedMs) +
        ". Измеренный SQL-интервал занял " + ms(sql.durationMs) +
        ". Это ожидание входит и во время ответа кассы.";
    }

    const chart = el("ol", undefined, "waterfall");
    chart.setAttribute("aria-label", "Интервалы на общей шкале времени");
    const parents = new Map(spans.map(s => [s.spanId, s]));
    for (const span of spans) {
      const row = el("li", undefined, "span-row");
      const label = el("div", undefined, "span-label");
      label.append(el("strong", span.name),
                   el("small", span.service + " · " + span.kind + " · " + span.status));
      const track = el("div", undefined, "track");
      track.setAttribute("aria-hidden", "true");
      const bar = el("span", undefined, "bar");
      const left = durationMs ? Math.max(0, Math.min(100, 100 * span.startMs / durationMs)) : 0;
      const width = durationMs ? Math.max(0, Math.min(100 - left, 100 * span.durationMs / durationMs)) : 0;
      bar.style.left = left + "%";
      bar.style.width = width + "%";
      track.append(bar);
      const parent = parents.get(span.parentId);
      const relation = parent ? "Внутри «" + parent.name + "»" : "Начало трассы";
      const timing = relation + " · старт +" + ms(span.startMs) + " · длительность " + ms(span.durationMs);
      row.append(label, track, el("small", timing, "span-timing"));
      chart.append(row);
    }

    const ids = spans.map(span =>
      span.name + "\n  span_id   " + span.spanId + "\n  parent_id " + (span.parentId || "корень")
    ).join("\n\n");
    container.replaceChildren(
      metrics([
        ["Ответ бронирования", "HTTP " + data.httpStatus, data.httpStatus === 200 ? "ok" : "attention"],
        ["Весь запрос", ms(durationMs)],
        ["SQL-интервал", sql ? ms(sql.durationMs) : "Запроса не было"],
      ]),
      el("p", observation, "note"),
      el("h3", "Где прошло время"),
      el("p", "Полосы начинаются в момент входа в каждую операцию. Время дочерней операции уже входит во время родительской."),
      chart,
      disclosure("Сквозной идентификатор и заголовок traceparent",
        el("p", "Trace ID объединяет интервалы этой кассы и бронирования."),
        snippet(data.traceId),
        el("p", "Заголовок внутреннего HTTP-запроса содержит версию, Trace ID, ID исходящего интервала и флаги трассировки."),
        snippet(data.traceparent), snippet(ids)),
      auditViewer(logs),
    );
  }

  function renderRestore(container, data) {
    const lost = data.lostIds.length ? data.lostIds.join(", ") : "нет";
    const timeline = el("ol", undefined, "timeline");
    for (const entry of data.timeline) {
      const line = el("li");
      line.append(el("strong", entry.minute + " мин"), " · " + entry.label);
      timeline.append(line);
    }
    const checks = [
      ["Целостность файла", data.integrity, data.integrity === "ok" ? "ok" : "attention"],
      ["Номера, места и суммы на момент снимка", data.rowsMatch ? "Совпали" : "Расхождение", data.rowsMatch ? "ok" : "attention"],
      ["Сумма восстановленных броней", rubles.format(data.restoredTotalCents / 100)],
    ];
    const rpoReading = "От снимка до отказа прошло " + data.dataGapMin + " учебных минут. " +
      (data.rpoMet ? "Это укладывается в цель RPO." : "Это дольше, чем допускает RPO.");
    const rtoReading = "На восстановление файла и проверку броней ушло " + ms(data.recoveryMs) +
      " по часам стенда. " + (data.rtoMet ? "Цель RTO выполнена." : "Цель RTO пропущена.");
    container.replaceChildren(
      metrics([
        ["Окно потери данных", data.dataGapMin + " мин", data.rpoMet ? "ok" : "attention"],
        ["Целевой RPO", data.rpoTargetMin + " мин"],
        ["Время восстановления", ms(data.recoveryMs), data.rtoMet ? "ok" : "attention"],
        ["Целевой RTO", ms(data.rtoTargetMs)],
      ]),
      el("p", rpoReading + " " + rtoReading, "note"),
      el("h3", "Сверка с подтверждёнными продажами"),
      metrics([["До аварии", data.beforeIds.join(", ")], ["Вернулись из копии", data.restoredIds.join(", ")],
               ["Потерянные подтверждённые брони", lost, data.lostIds.length ? "attention" : "ok"]]),
      el("p", "Проверка сравнивает содержимое восстановленной базы с продажами на момент снимка. Подтверждения, выданные позже снимка, нужно сверить по отдельному журналу."),
      metrics(checks),
      el("h3", "Когда зафиксировали копию"),
      el("p", "Минуты в этой истории заданы сценарием. Опыт выполняет все операции с файлами и измеряет восстановление в миллисекундах."),
      timeline,
    );
  }

  function renderEvent(container, data) {
    const producer = data.spans.find(span => span.kind === "PRODUCER");
    const consumer = data.spans.find(span => span.kind === "CONSUMER");
    const linked = Boolean(producer && consumer && producer.traceId === consumer.traceId &&
      consumer.parentId === producer.spanId);
    const traceIds = [...new Set(data.spans.map(span => span.traceId))];
    const index = new Map(data.spans.map(span => [span.spanId, span]));
    const lineage = el("ol", undefined, "timeline");
    for (const span of data.spans) {
      const row = el("li");
      const parent = index.get(span.parentId);
      const traceNumber = traceIds.indexOf(span.traceId) + 1;
      const origin = parent ? "родитель «" + parent.name + "»" : "начало самостоятельной трассы";
      row.append(el("strong", span.name), el("p", span.kind + " · трасса " + traceNumber + " · " + origin));
      lineage.append(row);
    }
    const comparison = linked
      ? "Обработчик прочитал traceparent из записи Kafka. У отправителя и обработчика общий Trace ID, а parent_id обработчика указывает на интервал отправки."
      : "Обработчик начал новую трассу. В журнале Kafka остался адрес записи, по которому можно проверить доставку.";
    const evidence = [producer, consumer].filter(Boolean).map(span =>
      span.kind + "\ntrace_id   " + span.traceId + "\nspan_id    " + span.spanId +
      "\nparent_id  " + (span.parentId || "корень")).join("\n\n");
    container.replaceChildren(
      metrics([["Число трасс", traceIds.length], ["Контекст в Kafka", data.header ? "Передан" : "Отсутствует"],
               ["Строк для этой брони в SQLite", data.rows, data.rows === 1 ? "ok" : "attention"]]),
      el("p", comparison, "note"),
      el("h3", "Путь одного события"),
      el("p", "Топик " + data.topic + ", партиция " + data.partition + ", offset " + data.offset + ". По этому адресу обработчик прочитал опубликованное событие."),
      lineage,
      disclosure("Сопоставить идентификаторы отправителя и обработчика",
        el("p", data.header ? "Заголовок из полученной записи Kafka" : "Запись получена без заголовка traceparent."),
        ...(data.header ? [snippet(data.header)] : []), snippet(evidence)),
    );
  }

  Object.assign(window, { renderTrace, renderRestore, renderEvent });
})();
