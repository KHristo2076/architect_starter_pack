"use strict";

const experiments = {
  order: {
    title:"Кому достанется кресло A7?",
    text:"В зале одно место за 125 ₽. Покупатель A дважды отправляет запрос брони, затем место просит B. Касса удерживает его на 60 учебных секунд. Предскажи, что покажут журнал списаний и таблица билетов, если ответ об оплате потеряется.",
    label:"Что произойдёт при оплате", modes:{lost:"Ответ потерялся после списания",normal:"Обычная покупка",expired:"Срок брони истёк до оплаты",offline:"Провайдер временно недоступен"},
  },
  load: {
    title:"Сколько времени покупатель ждёт статус брони?",
    text:"Касса удержит место A7 для покупателя A. Пульт 40 раз прочитает по HTTP её состояние HELD — место занято бронью, оплата ещё впереди. Каждый запрос пройдёт через Spring до PostgreSQL. Измени число параллельных покупателей и сравни результаты двух запусков.",
    label:"Сколько запросов может идти одновременно", modes:{one:"Один",four:"До четырёх"},
  },
  migration: {
    title:"Можно ли переводить запись из Jira в Eva?",
    text:"Две отдельные учебные базы хранят задачи, комментарии, историю и права под разными идентификаторами. Выбери условие переноса и предскажи, какая система должна принимать запись после сверки.",
    label:"Условия репетиции", modes:{clean:"Пробный перенос",resume:"Обрыв внутри второй порции",mismatch:"Изменилось одно право",return:"Возврат после нового комментария"},
  },
};
const names = {FREE:"Свободно", HELD:"Бронь удерживается", PAYING:"Идёт сверка оплаты", PAID:"Оплачено", EXPIRED:"Срок истёк"};
const work = document.getElementById("work"), statusLine = document.getElementById("status");
const modeSelect = document.getElementById("mode"), runButton = document.getElementById("run");
let section, revision = 0;

function updateOrderMap(result) {
  const old = document.getElementById("order-map");
  if (section !== "order") { old?.remove(); return; }

  const figure = capNode("figure", undefined, "order-map");
  figure.id = "order-map";
  const caption = capNode("figcaption", "Как запрос доходит до списания");
  const graph = capNode("div", undefined, "checkout-graph");
  function box(position, title, description, observation) {
    const card = capNode("div", undefined, "checkout-node " + position);
    card.append(capNode("strong", title), capNode("span", description));
    if (observation) card.append(capNode("b", observation, "observed"));
    return card;
  }
  function edge(position, protocol, label) {
    const line = capNode("div", undefined, "checkout-edge " + position);
    line.append(capNode("strong", protocol), capNode("small", label));
    return line;
  }
  graph.append(
    box("buyer", "Покупатель", "На стенде пульт отправляет запросы от A и B."),
    edge("to-cashdesk", "HTTP", "бронь или оплата"),
    box("cashdesk", "Касса · Spring Boot", "Принимает бронь, просит банк списать 125 ₽ и выдаёт билет по чеку."),
    edge("to-bank", "HTTP", "ключ платежа"),
    box("provider", "Учебный банк", "Ведёт собственный журнал списаний в SQLite.",
      result && "Попыток оплаты " + result.final.attempts + ", списаний " + result.final.charges),
    edge("to-store", "JDBC", "SQL от кассы"),
    box("store", "База кассы · PostgreSQL", "Хранит владельца места, состояние брони и выданный билет.",
      result && "Заказ A · " + result.final.state + " · билетов " + result.final.tickets)
  );
  figure.append(caption, graph, capNode("p",
    "Касса сначала фиксирует PAYING в своей базе. Затем вызывает банк по ключу платежа. Получив чек, касса одной транзакцией сохраняет билет и PAID. Для сверки пульт читает оба журнала."));
  if (old) old.replaceWith(figure);
  else document.getElementById("premise").after(figure);
}

function renderOrder(panel, r) {
  updateOrderMap(r);
  const show = capNode;
  panel.append(show("h2","Что увидели касса и провайдер"),
    capFacts([["Заказ A", names[r.final.state]],["Текущее право на A7", r.final.seatOwner || "Место свободно"],
      ["Списания", r.final.charges + " · " + r.final.chargedMinor/100 + " ₽"],["Билеты",r.final.tickets]]));
  const sequence = show("ol", undefined, "steps order-steps");
  for (const s of r.steps) {
    const row = show("li");
    row.append(show("strong",s.label),show("p",s.detail),
      show("small", "Секунда " + s.at + " · HTTP " + s.http + " · заказ A: " + names[s.state] +
      " · списаний " + s.charges + " · билетов " + s.tickets));
    sequence.append(row);
  }
  panel.append(show("h3","Путь заказа"), sequence);
  const checks = show("ul",undefined,"checks");
  for (const c of r.checks) checks.append(show("li",(c.ok ? "Подтверждено · " : "Не выполнено · ") + c.label,c.ok ? "pass" : "fail"));
  panel.append(show("h3","Проверка инвариантов"), checks, capDetails("Границы транзакций и ключ оплаты",
    show("p","Spring фиксирует переход к PAYING в PostgreSQL до вызова провайдера по HTTP. У провайдера свой журнал и уникальный ключ списания. После получения чека касса записывает билет и PAID в одной локальной транзакции."),
    show("p","Ожидающая оплаты бронь сохраняет место до сверки. Если провайдер не восстановится, нужен отдельный процесс сверки. На этом стенде его роль выполняет повтор запроса."),
    show("pre","Заказ / ключ оплаты A: " + r.orderId + "\nОбращений к провайдеру: " + r.final.attempts)));
}
function renderLoad(panel,r) {
  const fmt = n => new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(n);
  const count = Math.ceil(.95*r.requests);
  panel.append(capNode("h2","Измерения этого прогона"),
    capFacts([["Чтения с ожидаемым состоянием",r.ok+" из "+r.requests],["Ошибки",r.errors],["Параллельность",r.workers],
      ["Длительность прогона",fmt(r.elapsedMs)+" мс"],["Завершения в секунду",fmt(r.rps)]]));
  const bars = capNode("div",undefined,"timings");
  for (const [label,ms] of [["p50",r.p50Ms],["p95",r.p95Ms],["max",r.maxMs]]) {
    const row = capNode("div"), track = capNode("div",undefined,"track"), bar=capNode("i");
    bar.style.width = (r.maxMs ? 100*ms/r.maxMs : 0) + "%";track.append(bar);
    row.append(capNode("strong",label),track,capNode("span",fmt(ms)+" мс"));bars.append(row);
  }
  panel.append(capNode("h3","Задержка до ответа"),bars,
    capNode("p","В отсортированном ряду p95 — замер №"+count+" из "+r.requests+". Время каждого запроса измерено на пульте, включая HTTP и чтение из базы. В общий темп входят все завершённые попытки."),
    capNode("p","Этот короткий закрытый профиль читает один заказ. Для вывода о распродаже потребуется другой опыт со смесью чтений, броней и оплат по разным местам.","callout"),
    capDetails("Все задержки в миллисекундах",capNode("pre",r.samplesMs.map(fmt).join(" · "))));
}
function attachment(panel, run) {
  const actions = capNode("div", undefined, "attach");
  const button = capNode("button", "Приложить протокол к защите");
  const message = capNode("span"); message.setAttribute("role","status");
  const open = capNode("a","Открыть мою защиту"); open.href="#defense";
  button.onclick = async () => {
    button.disabled=true;
    try {
      await capRequest("/api/attach",{id:run.id});
      message.textContent="Протокол сохранён.";
      button.textContent="Приложено к защите";
    } catch(error) { button.disabled=false;message.textContent=error.message; }
  };
  actions.append(button,open,message);
  panel.append(actions);
}
function clearRun() {
  revision++; work.replaceChildren(); statusLine.textContent=""; runButton.disabled=false;
}
function navigate() {
  clearRun();
  section=location.hash.slice(1);
  if (section!=="defense" && !Object.hasOwn(experiments,section)) section="order";
  for(const link of document.querySelectorAll("nav a")) {
    if(link.hash==="#"+section)link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  updateOrderMap();
  const defense = section==="defense";
  document.getElementById("setup").hidden=defense;
  if(defense) {
    const panel=capNode("section",undefined,"card notebook");work.append(panel);
    mountDefense(panel);
    return;
  }
  const config=experiments[section];
  document.getElementById("heading").textContent=config.title;
  document.getElementById("premise").textContent=config.text;
  document.getElementById("mode-label").textContent=config.label;
  modeSelect.replaceChildren(...Object.entries(config.modes).map(([value,name])=>new Option(name,value)));
}
document.getElementById("experiment").onsubmit=async e=>{
  e.preventDefault();clearRun();updateOrderMap();
  const current=revision,kind=section;
  runButton.disabled=true;statusLine.textContent="Стенд выполняет опыт…";
  try {
    const run=await capRequest("/api/run",{kind,mode:modeSelect.value});
    if(current!==revision) return;
    const panel=capNode("section",undefined,"card result");
    if(kind==="order") renderOrder(panel,run.result);
    if(kind==="load") renderLoad(panel,run.result);
    if(kind==="migration") renderMigration(panel,run.result);
    attachment(panel,run);work.append(panel);
    statusLine.textContent="Опыт завершён.";
  } catch(error) {
    if(current===revision)statusLine.textContent=error.message;
  } finally {if(current===revision)runButton.disabled=false;}
};
modeSelect.onchange=()=>{clearRun();updateOrderMap();};
window.addEventListener("hashchange",navigate);
navigate();
