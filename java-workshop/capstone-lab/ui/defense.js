"use strict";

window.mountDefense = (() => {
  const sections = [
    ["TicketFlow", "requirements", "Требования и инварианты", "Что обещано покупателю и организатору? Запиши инвариант кресла, единицу нагрузки и допустимую цену ошибки."],
    ["TicketFlow", "design", "Границы и путь заказа", "Проведи заказ от выбора места до билета. Укажи владельца каждого состояния и как связать две записи после тайм-аута."],
    ["TicketFlow", "decision", "Архитектурное решение", "Какой вызов оставишь синхронным, где подойдёт событие? Сравни два варианта и назови условие пересмотра."],
    ["TicketFlow", "measurements", "Опыт и предел вывода", "Приведи ID прогона, предсказание и результат. Для нагрузки запиши число клиентов, p95, ошибки и границы выборки."],
    ["Перенос Jira → Eva", "mapping", "Ключи, связи и права", "Как найдёшь соответствие задачи и её комментария? По каким полям обнаружишь потерянную связь или лишнее право?"],
    ["Перенос Jira → Eva", "switch", "Переключение и возврат", "Запиши порог для остановки, владельца решения и порядок записи во время перехода. Как вернёшь комментарий, принятый после переключения?"],
    ["Защита", "risks", "Приёмка и следующий эксперимент", "Какой риск остался? Укажи порог приёмки, владельца, следующий опыт и результат, при котором придётся менять решение."],
    ["Защита", "audience", "Ответ трём аудиториям", "Объясни одну развилку организатору, разработчику и дежурному. Какие разные действия им предстоят и каким измерением ты их обоснуешь?"],
  ];
  const rubric = [
    "Свяжи заказ на A7 в кассе со списанием в журнале провайдера по ключу платежа. Смог бы коллега по твоему объяснению установить, было ли списание после потери ответа?",
    "Назови долю ошибок вместе с размером выборки, а задержку — с единицами и числом клиентов. Какую нагрузку ещё предстоит проверить?",
    "Найди исходный ключ, запись Eva и её владельца. Объясни, какое расхождение прав остановит перенос даже при одинаковом числе строк.",
    "Назови условие возврата, последний подтверждённый шаг и способ сохранить новые записи. Кто принимает решение после сверки?",
  ];
  const kinds = {order:"Заказ", load:"Нагрузка на чтение", migration:"Перенос Jira → Eva"};
  const modes = {normal:"штатный путь", lost:"потеря ответа", expired:"истечение брони", offline:"отказ зависимости",
    one:"один клиент", four:"четыре клиента", clean:"полный перенос", resume:"остановка и повтор",
    mismatch:"расхождение прав", return:"возврат после новой записи"};
  const entities = {projects:"Проекты", users:"Пользователи", issues:"Задачи", comments:"Комментарии",
    history:"События истории", acl:"Правила доступа"};
  const storageKey = "ticketflow-capstone-notes-v1";
  const drafts = new Map();
  let pendingSave;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) || "{}");
    for (const [,key] of sections) {
      const entry = saved[key];
      if (entry && typeof entry.text === "string" && typeof entry.base === "string") drafts.set(key, entry);
    }
  } catch { /* An in-memory draft still survives view changes. */ }

  function retain() {
    try { sessionStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(drafts))); } catch {}
  }
  function descriptions(run) {
    const r = run.result;
    if (run.kind === "order") {
      const f = r.final;
      return [
        "Заказ " + r.orderId + ", место " + r.seat + ", цена " + r.priceMinor + " коп.",
        "Итог кассы — " + f.state + ", билетов " + f.tickets + ", владелец места " + (f.seatOwner || "отсутствует") + ". Обращений к банку " + f.attempts + ", списаний " + f.charges + ", всего " + f.chargedMinor + " коп.",
        ...r.steps.map(s => s.at + " с · " + s.label + " · HTTP " + s.http + " · " + s.state + " · списаний " + s.charges + ", билетов " + s.tickets),
        ...r.checks.map(c => (c.ok ? "Подтверждено — " : "Проверка не пройдена — ") + c.label),
      ];
    }
    if (run.kind === "load") {
      return [
        "Чтение брони, параллельных клиентов " + r.workers + ". Выполнено " + r.requests + " запросов, успешных " + r.ok + ", ошибок " + r.errors + ".",
        "Весь прогон занял " + r.elapsedMs + " мс. Измеренная интенсивность " + r.rps + " запросов/с.",
        "По всем попыткам p50 = " + r.p50Ms + " мс, p95 = " + r.p95Ms + " мс, максимум " + r.maxMs + " мс.",
      ];
    }
    if (run.kind !== "migration") return ["Данные незнакомого формата. Сверь результаты на стенде."];
    const lines = [r.outcome, "Активная система — " + r.active + ". Дублей по устойчивым ключам — " + r.duplicates + ".",
      ...r.checks.map(c => entities[c.kind] + " · Jira " + c.sourceCount + ", Eva " + c.targetCount + ", отсутствует в Eva " +
        c.missing + ", лишних " + c.extra + ", изменено " + c.changed + ". Сверка " + (c.ok ? "пройдена." : "не пройдена.")),
      ...r.differences.map(d => "Расхождение " + d.key + " · " + d.detail),
      "Контрольные точки — " + r.checkpoints.map(c => c.stage + " (" + c.value + ")").join(", ") + ".",
    ];
    for (const [kind,label] of Object.entries(entities)) {
      const pairs = r.mapping.filter(item => item.kind === kind).map(item => item.source + " → " + item.target);
      if (pairs.length) lines.push(label + ", устойчивый ключ → ID в Eva · " + pairs.join(", ") + ".");
    }
    if (r.replayEvidence) {
      const p = r.replayEvidence;
      lines.push("После перезапуска подтверждена порция " + p.checkpoint + ". От прерванной порции осталось задач " +
        p.partialIssues + ", комментариев " + p.partialComments + ". До повтора соответствий " + p.beforeMappings +
        ", после " + p.afterMappings + ". Прежние ID сохранились — " + (p.sameMappings ? "да." : "нет."));
    }
    if (r.returnEvidence) {
      const p = r.returnEvidence;
      lines.push("Новый комментарий " + p.commentKey + ", подтверждение в Eva — " + (p.acceptedInEva ? "да" : "нет") +
        ". Применено в Jira " + p.appliedToJira + ", при повторе добавлено " + p.replayInserted + ". Итоговая сверка — " +
        (p.verified ? "пройдена." : "не пройдена."));
    }
    return lines;
  }
  function runTitle(run) { return (kinds[run.kind] || run.kind) + " · " + (modes[run.mode] || run.mode); }
  function markdown(saved, evidence) {
    const lines = ["# Защита архитектурного проекта", ""];
    if (drafts.size) lines.push("Экспорт включает несохранённые правки этой вкладки.", "");
    let current;
    for (const [group,key,label] of sections) {
      if (group !== current) { lines.push("## " + group, ""); current = group; }
      lines.push("### " + label, "", (drafts.get(key)?.text ?? saved[key] ?? "").trim() || "Раздел пока не заполнен.", "");
    }
    lines.push("## Приложенные протоколы", "");
    if (!evidence.length) lines.push("Протоколов пока нет.", "");
    for (const run of evidence) {
      lines.push("### " + runTitle(run), "", "Прогон " + run.id + " · " + run.observed, "",
        ...descriptions(run).map(line => "- " + line), "");
    }
    return lines.join("\n");
  }
  function download(text) {
    const url = URL.createObjectURL(new Blob([text], {type:"text/markdown;charset=utf-8"}));
    const a = capNode("a"); a.href = url; a.download = "ticketflow-capstone.md";
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return async function mountDefense(container) {
    let saved = {}, evidence = [], locked = false;
    const status = capNode("p", "Загружаем тетрадь…");
    status.setAttribute("role", "status");
    // Each mounted view owns its own nodes. A late server response cannot repaint another tab.
    const panel = capNode("div");
    container.replaceChildren(panel, status);
    const visible = () => panel.isConnected && panel.parentNode === container;
    const conflicts = () => [...drafts.entries()].filter(([key, d]) => d.base !== (saved[key] || "") && d.text !== (saved[key] || ""));
    const button = (label, handler) => {
      const b = capNode("button", label); b.type = "button"; b.addEventListener("click", handler); return b;
    };

    async function load(message) {
      try {
        if (pendingSave) await pendingSave.catch(() => {});
        const state = await capRequest("/api/defense");
        if (!visible()) return;
        saved = state.notes; evidence = state.evidence;
        for (const [key,draft] of drafts)
          if (draft.text === (saved[key] || "")) drafts.delete(key);
        retain();
        render(message);
      } catch {
        if (!visible()) return;
        panel.replaceChildren(button("Повторить загрузку", () => load()));
        if (drafts.size) panel.append(button("Скачать только локальные правки", () => {
          const lines = ["# Несохранённые правки к защите", ""];
          for (const [group,key,title] of sections) {
            if (drafts.has(key)) lines.push("## " + group + " · " + title, "", drafts.get(key).text, "");
          }
          download(lines.join("\n"));
        }));
        status.textContent = drafts.size ? "Сервер недоступен. Правки этой вкладки остались в черновике." : "Не удалось прочитать тетрадь с сервера.";
      }
    }
    async function save() {
      if (locked || !drafts.size || conflicts().length) return;
      const before = {}, changes = {};
      for (const [key, d] of drafts) { before[key] = d.base; changes[key] = d.text; }
      locked = true;
      for (const input of panel.querySelectorAll("textarea,button")) input.disabled = true;
      status.textContent = "Сохраняем правки…";
      let refresh = false;
      pendingSave = capRequest("/api/notes", {changes,before});
      try {
        await pendingSave;
        for (const [key,text] of Object.entries(changes)) {
          saved[key] = text;
          if (drafts.get(key)?.text === text) drafts.delete(key);
        }
        retain();
        if (visible()) render("Аргументы сохранены на сервере.");
      } catch (error) {
        if (error.status === 409) refresh = true;
        else if (visible()) render("Сохранение не удалось. Правки остались в этой вкладке. Можно повторить или скачать Markdown.");
      } finally {
        pendingSave = undefined;
        locked = false;
      }
      if (refresh && visible()) await load("Сравни текст со свежей записью и выбери, какую версию сохранить.");
    }

    function render(message) {
      const body = document.createDocumentFragment();
      body.append(capNode("h2", "Тетрадь защиты"),
        capNode("p", "Запиши своё решение и свяжи его с измерениями. В заданиях курса проверяются ответы на учебные случаи. Собственные аргументы можно обсудить по вопросам для защиты."));
      const rubricList = capNode("ol");
      for (const prompt of rubric) rubricList.append(capNode("li", prompt));
      body.append(capDetails("Вопросы для самопроверки перед защитой", rubricList));
      const conflicting = new Set(conflicts().map(([key]) => key));
      const saveButton = button("Сохранить аргументы", save);
      function update(message) {
        saveButton.disabled = !drafts.size || conflicts().length > 0;
        status.textContent = message || (conflicts().length ? "Обнаружены разные версии текста. Сравни их ниже."
          : drafts.size ? "Есть несохранённые правки в этой вкладке." : "На экране сохранённая версия тетради.");
      }
      let group;
      for (const [name,key,title,prompt] of sections) {
        if (name !== group) { body.append(capNode("h3",name)); group = name; }
        const label = capNode("label", title);
        const id = "cap-defense-" + key;
        const help = capNode("p",prompt); help.id = id + "-help";
        const input = capNode("textarea"); input.id = id; label.htmlFor = id;
        input.rows = 3; input.maxLength = 4000;
        input.setAttribute("aria-describedby", help.id);
        input.value = drafts.get(key)?.text ?? saved[key] ?? "";
        input.addEventListener("input", () => {
          const preceding = drafts.get(key);
          if (input.value === (saved[key] || "")) drafts.delete(key);
          else drafts.set(key, {base: preceding?.base ?? saved[key] ?? "", text: input.value});
          retain(); update();
        });
        const field = capNode("div", undefined, "notebook-field"); field.append(label,help,input);
        if (conflicting.has(key)) {
          const resolve = capNode("div", undefined, "callout");
          resolve.append(capNode("strong", "В другой вкладке этот раздел изменился."),
            capNode("p", "Сохранённая версия"), capNode("pre", saved[key] || "Пустой раздел"),
            button("Оставить текст из редактора", () => {
              if (input.value !== (saved[key] || "")) drafts.set(key,{base:saved[key] || "",text:input.value});
              else drafts.delete(key);
              retain(); render("Версии сопоставлены. Сохрани правки, чтобы записать выбранный текст на сервер.");
            }),
            button("Принять сохранённую версию", () => { drafts.delete(key); retain(); render(); }));
          field.append(resolve);
        }
        body.append(field);
      }
      const controls = capNode("div",undefined,"actions");
      controls.append(saveButton, button("Скачать защиту в Markdown", () => download(markdown(saved,evidence))));
      body.append(controls, capNode("h3", "Приложенные протоколы"));
      if (!evidence.length) body.append(capNode("p", "Проведи опыт с заказом, нагрузкой или переносом и приложи его результат к защите. Здесь появятся его номер и измерения."));
      for (const run of evidence) {
        const list = capNode("ul");
        for (const line of descriptions(run)) list.append(capNode("li",line));
        body.append(capDetails(runTitle(run), capNode("p","Прогон " + run.id + " · " + run.observed), list));
      }
      panel.replaceChildren(body);
      update(message);
    }
    await load();
  };
})();
