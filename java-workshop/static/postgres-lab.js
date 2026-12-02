"use strict";

const pgTables = {
  events: {
    title: "Концерты", columns: "id · title", order: "id",
    detail: "Одна строка — один концерт. Его id связывает афишу с креслами и бронями.",
  },
  seats: {
    title: "Кресла", columns: "event_id · seat_no · price_cents", order: "event_id, seat_no",
    detail: "Одно кресло на конкретном концерте. A1 встречается в разных залах, поэтому ищи по паре (event_id, seat_no). Цена указана в копейках.",
  },
  bookings: {
    title: "Брони", columns: "id · event_id · seat_no · status · price_cents", order: "id",
    detail: "Одна бронь для пары (event_id, seat_no). price_cents фиксирует цену при бронировании. Полученные деньги учитываются в payments.",
  },
  payments: {
    title: "Оплаты", columns: "id · booking_id · paid_cents · paid_at", order: "id",
    detail: "Одна строка — одно поступление денег. booking_id связывает его с бронью. Одна бронь может быть оплачена несколькими платежами.",
  },
  price_migration: {
    title: "Сверка цен", columns: "booking_id · old_rubles · new_cents", order: "booking_id",
    detail: "Учебная копия цен во время миграции. old_rubles хранит точную цену в рублях. new_cents содержит результат переноса в копейки и может быть NULL.",
  },
};

function pgTable(columns, rows) {
  const headers = columns.map((col) => `<th scope="col">${esc(col)}</th>`).join("");
  const values = rows.map((row) => `<tr>${row.map((v) =>
    `<td>${v === null ? '<span class="pg-null">NULL</span>' : esc(typeof v === "object" ? JSON.stringify(v) : v)}</td>`).join("")}</tr>`).join("");
  return `<div class="pg-table-scroll" tabindex="0" role="region" aria-label="Результат запроса"><table class="pg-table"><thead><tr>${headers}</tr></thead><tbody>${values}</tbody></table></div>${rows.length ? "" : '<p class="pg-empty">Запрос вернул 0 строк.</p>'}`;
}

function pgCatalog(lesson, open) {
  const names = Object.keys(pgTables).filter((name) => lesson.pgMigration || name !== "price_migration");
  const tabs = names.map((name) => `<button type="button" class="pg-tab" data-table="${name}" aria-pressed="false">${name}</button>`).join("");
  return `<details class="pg-tool pg-catalog" ${open ? "open" : ""}><summary>Таблицы TicketFlow</summary>
    <div class="pg-table-tabs" aria-label="Выбор таблицы">${tabs}</div>
    <div class="pg-definition" aria-live="polite"></div><button class="btn secondary pg-inspect" type="button">Посмотреть строки</button>
    <div class="pg-data" aria-live="polite"></div></details>`;
}

function bindPgCatalog(root, initial) {
  const buttons = [...root.querySelectorAll("[data-table]")];
  const preview = root.querySelector(".pg-inspect");
  const area = root.querySelector(".pg-data");
  let generation = 0;
  let active;
  function select(name) {
    generation++;
    active = name;
    const table = pgTables[name];
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.table === name)));
    root.querySelector(".pg-definition").innerHTML =
      `<h3>${table.title}</h3><code>${table.columns}</code><p>${table.detail}</p>`;
    preview.disabled = false;
    area.replaceChildren();
  }
  buttons.forEach((b) => {b.onclick = () => select(b.dataset.table);});
  preview.onclick = async () => {
    const current = ++generation;
    preview.disabled = true;
    area.textContent = "Читаем таблицу…";
    try {
      const result = await api("/api/sql/preview", "POST", {code: `SELECT * FROM ${active} ORDER BY ${pgTables[active].order} LIMIT 12`});
      if (current === generation) area.innerHTML = runOutput(result);
    } catch (error) {
      if (current === generation) area.textContent = error.message;
    } finally {
      if (current === generation) preview.disabled = false;
    }
  };
  select(initial);
}

function bindPgBuilder(root, lesson, draft, change) {
  let selected = {};
  try { selected = JSON.parse(draft) || {}; } catch { /* Restore controls with defaults. */ }
  root.innerHTML = `<div class="pg-picks">${lesson.ddlFields.map((f) =>
    `<label>${esc(f.label)}<select name="${esc(f.id)}">${f.options.map((o, i) =>
      `<option value="${i}" ${selected[f.id] === i ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select></label>`
  ).join("")}</div><div class="codebox"><pre><code></code></pre></div>`;
  function update(save) {
    const clauses = {};
    const values = {};
    lesson.ddlFields.forEach((field) => {
      const index = Number(root.querySelector(`select[name="${field.id}"]`).value);
      values[field.id] = index;
      clauses[field.id] = field.options[index].sql;
    });
    const statements = [
      ["event_id integer NOT NULL", clauses.event].filter(Boolean).join(" "),
      "seat_no text NOT NULL",
      ["price_cents integer", clauses.nullable, clauses.price].filter(Boolean).join(" "),
    ];
    if (clauses.key) statements.push(clauses.key);
    root.querySelector("code").textContent = "CREATE TABLE seats (\n  " + statements.join(",\n  ") + "\n);";
    if (save) change(JSON.stringify(values));
  }
  root.onchange = () => update(true);
  update(false);
}

function bindPgPlan(root) {
  const select = "SELECT id, paid_cents FROM payments WHERE booking_id = 101 ORDER BY paid_at, id";
  root.innerHTML = `<h3>План запроса на учебных данных</h3><p>Найди способ чтения таблицы и оцени, сколько строк планировщик ожидает после фильтра. Включи выполнение запроса, чтобы сравнить оценку с фактом.</p>
    <label class="pg-toggle"><input type="checkbox"> Выполнить запрос и измерить фактические строки</label>
    <div class="codebox"><pre><code></code></pre></div>
    <button class="btn secondary" type="button">Посмотреть план</button><div class="pg-data" aria-live="polite"></div>`;
  const measure = root.querySelector("input");
  const button = root.querySelector("button");
  const code = root.querySelector("code");
  const area = root.querySelector(".pg-data");
  function reset() {
    code.textContent = (measure.checked ? "EXPLAIN (ANALYZE, BUFFERS) " : "EXPLAIN ") + select;
    area.replaceChildren();
  }
  measure.onchange = reset;
  reset();
  button.onclick = async () => {
    button.disabled = measure.disabled = true;
    area.textContent = "PostgreSQL строит план…";
    try {
      const result = await api("/api/sql/preview", "POST", {code: code.textContent});
      area.innerHTML = runOutput(result);
    } catch (error) { area.textContent = error.message; }
    finally { button.disabled = measure.disabled = false; }
  };
}

function bindPgRace(root) {
  root.innerHTML = `<h3>Две кассы, последнее кресло</h3><p>Аня первой меняет свободное место и держит транзакцию открытой. Миша в другом соединении пытается занять это же место. Предскажи, сколько строк изменит каждый, когда Аня выполнит COMMIT.</p>
    <button class="btn dark" type="button">Запустить две транзакции</button><div class="pg-data" aria-live="polite"></div>`;
  const button = root.querySelector("button");
  const area = root.querySelector(".pg-data");
  button.onclick = async () => {
    button.disabled = true;
    area.textContent = "Кассы подключаются к PostgreSQL…";
    try {
      const result = await api("/api/sql/race", "POST", {});
      const tickets = result.attempts.map(({client, affected}) =>
        `<div><span>${esc(client)}</span><strong>${Number(affected)}</strong><small>изменено строк</small></div>`).join("");
      const steps = result.steps.map((s) => `<li>${esc(s)}</li>`).join("");
      area.innerHTML = `<div class="pg-attempts">${tickets}</div><ol class="pg-race-log">${steps}</ol><p>${esc(result.detail)}</p>`;
    } catch (error) { area.textContent = error.message; }
    finally { button.disabled = false; }
  };
}

function bindSeatIdentity(root) {
  const events = [[1, "Орбита"], [2, "Волна"]];
  root.innerHTML = `<figure class="seat-pair"><figcaption>Какое A1 ищет касса?</figcaption>
    <p>В обоих залах есть ряд A и место 1. Добавь к номеру кресла концерт и посмотри, какие карточки останутся в выборке.</p>
    <div class="pg-table-tabs" aria-label="Условие выборки"><button type="button" class="pg-tab" data-event="0">Только A1</button>
    ${events.map(([id, name]) => `<button type="button" class="pg-tab" data-event="${id}">A1 · ${name}</button>`).join("")}</div>
    <div class="seat-cards">${events.map(([id, name]) => `<div class="seat-card" data-card="${id}"><span>${name}</span><strong>A1</strong><small>event_id = ${id}</small></div>`).join("")}</div>
    <div class="codebox"><pre><code></code></pre></div><p class="seat-match" aria-live="polite"></p></figure>`;
  function choose(id) {
    for (const tab of root.querySelectorAll("[data-event]"))
      tab.setAttribute("aria-pressed", String(Number(tab.dataset.event) === id));
    for (const card of root.querySelectorAll("[data-card]"))
      card.classList.toggle("outside", id !== 0 && Number(card.dataset.card) !== id);
    root.querySelector("code").textContent = "SELECT event_id, seat_no FROM seats\nWHERE seat_no = 'A1'" + (id ? " AND event_id = " + id : "") + ";";
    root.querySelector(".seat-match").textContent = id
      ? `Одна строка. Пара (${id}, A1) указывает на конкретное кресло.`
      : "Две строки. По одному номеру кресла нельзя определить концерт.";
  }
  for (const tab of root.querySelectorAll("[data-event]"))
    tab.onclick = () => choose(Number(tab.dataset.event));
  choose(0);
}
