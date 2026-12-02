"use strict";

(() => {
  const example = '{"eventId":"concert","seat":"A1"}';
  const base = "/lab/http/";
  const activities = {
    inspect: "Отправь GET. Найди код ответа, Content-Type и состояние места A1. Этот вызов виден во вкладке Network браузера.",
    create: "Для нового опыта освободи места и сотри ключи кнопкой внизу. Создай бронь, прочитай её по Location, затем отправь POST на то же место с другим ключом.",
    repeat: "Для нового опыта освободи места и сотри ключи кнопкой внизу. Скрой ответ на один POST, затем повтори его с тем же ключом и телом. После этого поменяй место на A2 и повтори.",
  };
  window.httpLabPanel = function (mode) {
    return `<details class="http-lab" ${mode === "inspect" ? "open" : ""}>
      <summary>Лаборатория HTTP · Касса TicketFlow</summary>
      <p class="lab-instruction">${activities[mode]}</p>
      <form class="lab-form">
        <div class="lab-address"><label>Метод<select name="method"><option>GET</option><option ${mode === "inspect" ? "" : "selected"}>POST</option></select></label>
        <label>Путь<input name="path" required autocomplete="off" spellcheck="false" value="${base}${mode === "inspect" ? "events" : "bookings"}"></label></div>
        <div class="lab-post"><label>Idempotency-Key<input name="key" autocomplete="off" spellcheck="false" value="mobile-17"></label>
        <label>Тело · application/json<textarea name="body" rows="2" spellcheck="false">${example}</textarea></label>
        <label class="lab-loss"><input type="checkbox" name="loss">Скрыть ответ на следующий POST, как при обрыве связи</label></div>
        <div class="lab-actions"><button class="btn dark" type="submit">Отправить запрос</button>
        <button class="btn secondary" type="button" data-reset>Освободить места и стереть ключи</button></div>
      </form><small class="lab-session">Касса запоминает зал в cookie на сутки. При первом POST лаборатория сначала открывает зал запросом GET.</small><div class="lab-replies" aria-live="polite"></div></details>`;
  };

  function node(tag, value) {
    const element = document.createElement(tag);
    element.textContent = value;
    return element;
  }

  window.bindHttpLab = function (root) {
    const form = root.querySelector("form");
    const {method, path, key, body, loss} = form.elements;
    const replies = root.querySelector(".lab-replies");
    let busy = false;
    let sessionReady = false;

    function syncFields() {
      root.querySelector(".lab-post").hidden = method.value !== "POST";
    }
    method.onchange = () => {
      path.value = method.value === "GET" ? base + "events" : base + "bookings";
      syncFields();
    };
    syncFields();

    function log(info, details, location) {
      const row = node("details", "");
      row.open = true;
      row.append(node("summary", info), node("pre", details));
      if (location && /^\/lab\/http\/bookings\/[\w-]+$/.test(location)) {
        const follow = node("button", "Прочитать бронь по Location");
        follow.type = "button";
        follow.className = "text-link";
        follow.onclick = () => {
          if (busy) return;
          method.value = "GET";
          path.value = location;
          syncFields();
          form.requestSubmit();
        };
        row.append(follow);
      }
      if (replies.firstChild) replies.firstChild.open = false;
      replies.prepend(row);
      if (replies.children.length > 6) replies.lastChild.remove();
    }

    async function send(reset) {
      if (busy) return;
      const verb = reset ? "POST" : method.value;
      const target = reset ? base + "reset" : path.value.trim();
      if (!/^\/lab\/http\/(events|bookings(?:\/[\w-]+)?)$/.test(target) && !reset) {
        log("Проверь путь", "Доступные пути лаборатории: /lab/http/events, /lab/http/bookings и адрес из Location.");
        return;
      }
      busy = true;
      const controls = [...form.elements];
      controls.forEach((element) => { element.disabled = true; });
      const drop = !reset && verb === "POST" && loss.checked;
      const headers = {};
      let payload;
      if (verb === "POST" && !reset) {
        headers["Content-Type"] = "application/json";
        if (key.value) headers["Idempotency-Key"] = key.value;
        payload = body.value;
        loss.checked = false;
      }
      try {
        if (verb === "POST" && !sessionReady) {
          const hall = await fetch(base + "events");
          if (!hall.ok) throw new Error("session");
          await hall.text();
          sessionReady = true;
        }
        const response = await fetch(target, {method: verb, headers, body: payload});
        if (response.ok) sessionReady = true;
        if (drop) {
          await response.text();
          log(`${verb} ${target} · ответ скрыт`, "В этой модели запрос дошёл до кассы. Покупатель не получил статус и тело ответа. В DevTools обмен виден полностью.");
          return;
        }
        const location = response.headers.get("Location");
        const visible = ["Content-Type", "Location", "Idempotency-Replayed", "Allow"];
        const lines = visible.filter((name) => response.headers.has(name))
          .map((name) => name + ": " + response.headers.get(name));
        const text = await response.text();
        let display = text;
        try { display = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Show the original body. */ }
        log(`${verb} ${target} · ${response.status}`, lines.join("\n") + "\n\n" + display, location);
      } catch {
        log("Нет ответа кассы", "Проверь, открыт ли локальный сайт, и повтори запрос. При повторе бронирования сохрани исходный ключ.");
      } finally {
        controls.forEach((element) => { element.disabled = false; });
        busy = false;
      }
    }
    form.onsubmit = (event) => {
      event.preventDefault();
      send(false);
    };
    root.querySelector("[data-reset]").onclick = () => send(true);
  };

  window.bindHttpSequence = function (root, steps, draft, change) {
    let order = [];
    try {
      const saved = JSON.parse(draft);
      if (Array.isArray(saved))
        order = [...new Set(saved.filter((id) => steps.some((s) => s.id === id)))];
    } catch { /* Start with an empty timeline. */ }

    function button(label, action, title) {
      const control = node("button", label);
      control.type = "button";
      if (title) control.setAttribute("aria-label", title);
      control.onclick = () => {
        action();
        change(JSON.stringify(order));
        render();
        (root.querySelector(".step-bank button") || root.querySelector(".step-list button"))?.focus();
      };
      return control;
    }
    function render() {
      const bank = node("div", "");
      bank.className = "step-bank";
      for (const step of steps.filter((s) => !order.includes(s.id))) {
        bank.append(button(step.label, () => order.push(step.id), "Добавить событие: " + step.label));
      }
      const list = node("ol", "");
      list.className = "step-list";
      order.forEach((id, i) => {
        const text = steps.find((s) => s.id === id).label;
        const row = node("li", "");
        row.append(node("span", text));
        if (i > 0) row.append(button("↑", () => {
          [order[i - 1], order[i]] = [order[i], order[i - 1]];
        }, "Переместить выше: " + text));
        row.append(button("×", () => order.splice(i, 1), "Убрать событие: " + text));
        list.append(row);
      });
      const heading = node("h3", `Твоя последовательность · ${order.length} из ${steps.length}`);
      root.replaceChildren(heading, list);
      if (bank.children.length) root.append(node("h3", "Добавь следующее событие"), bank);
    }
    render();
  };

  const stages = [
    ["DNS", "Адрес по имени", "Браузер → DNS-резолвер", "Где находится tickets.example?", "Резолвер возвращает IP-адрес. В примере это 192.0.2.10."],
    ["TCP", "Соединение с портом", "Браузер ⇄ Сервер", "SYN → SYN-ACK → ACK", "Браузер устанавливает TCP-соединение с адресом 192.0.2.10 и портом 443."],
    ["TLS", "Защищённый канал", "Браузер ⇄ Сервер", "ClientHello → ответ сервера → Finished", "Стороны согласуют ключи. Браузер проверяет цепочку сертификата, имя сервера и доказательство владения закрытым ключом."],
    ["HTTP", "Запрос к кассе", "Браузер ⇄ Касса TicketFlow", "GET /events → 200 OK", "Браузер запрашивает список событий по защищённому соединению. Касса отвечает данными."],
  ];
  window.mountNetworkFlight = function (root) {
    const figure = node("figure", "");
    figure.className = "net-flight";
    const caption = node("figcaption", "Первый визит на https://tickets.example");
    const note = node("small", "Модель HTTPS с HTTP/1.1, новым соединением и пустым DNS-кэшем.");
    const controls = node("div", "");
    controls.className = "flight-controls";
    const display = node("div", "");
    display.className = "flight-display";
    display.setAttribute("aria-live", "polite");
    function select(i) {
      [...controls.children].forEach((el, j) => el.setAttribute("aria-pressed", String(i === j)));
      const [, title, peers, exchange, result] = stages[i];
      display.replaceChildren(node("small", peers), node("strong", title), node("code", exchange), node("p", result));
    }
    stages.forEach(([name], i) => {
      const step = node("button", name);
      step.type = "button";
      step.onclick = () => select(i);
      controls.append(step);
    });
    figure.append(caption, note, controls, display);
    root.replaceChildren(figure);
    select(0);
  };
})();
