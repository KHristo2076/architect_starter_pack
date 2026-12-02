"use strict";

function mountCapInterview(panel) {
  const people = [
    {
      role: "Покупатель Ира",
      questions: [
        {
          ask: "Тебе нужна быстрая касса?",
          answer: "Конечно. Я всегда хочу купить билет побыстрее.",
          followup: "Пока непонятны операция, начало ожидания и ожидаемый результат. Спроси про последнюю покупку или про экран после второго нажатия.",
        },
        {
          ask: "Что ты увидела после второго нажатия?",
          answer: "В банке уже было списание. Я снова нажала на А7 и увидела два разных номера заказа. Мне нужен один номер, чтобы найти билет.",
          check: "В тесте зафиксируй одно успешное подтверждение платежа и потеряй первый ответ кассы. Повтори ту же покупку с тем же ключом. Сравни номера заказов и посчитай билеты на A7. Ожидание для согласования — один заказ и один билет.",
          followup: "Два номера заказа сами по себе не доказывают два списания. Для проверки денег понадобятся подтверждённые операции у провайдера.",
        },
        {
          ask: "В какой момент ты решила, что билет уже твой?",
          answer: "Когда увидела в своих заказах билет на вечерний сеанс с моим местом. По одной строке в банке я не понимала, можно ли уже идти на концерт.",
          check: "После подтверждения заказа открыть «Мои заказы» повторно и прочитать тот же номер билета, сеанс и A7. Отдельно согласуй, что показывать в промежутке до подтверждения.",
          followup: "Уточни, какой срок ожидания устроит Иру и должно ли приложение подсказать, когда обновить статус.",
        },
      ],
    },
    {
      role: "Организатор концерта",
      questions: [
        {
          ask: "Касса должна быть надёжной?",
          answer: "Да, у входа всё должно работать.",
          followup: "Слово «надёжной» ещё нельзя проверить на стенде. Попроси показать два билета на одно место или назвать крайний срок сверки.",
        },
        {
          ask: "Чем отличались два билета на А7?",
          answer: "Номера билетов и заказов были разными. На обоих стояли вечерний сеанс и кресло A7. При проверке оба номера оказались действительными.",
          check: "Два зрителя одновременно выбирают одно кресло одного сеанса. После завершения обеих попыток в списке контролёра на это кресло максимум один действующий билет. Запиши, какое сообщение получит второй покупатель.",
          followup: "Отдельный случай — два показа одного и того же билета. Для него предстоит согласовать правила повторного прохода.",
        },
        {
          ask: "Сколько времени остаётся на сверку до входа?",
          answer: "Список можно получить в 18:45. Двери открываются в 19:00. К открытию я хочу увидеть все расхождения по местам.",
          check: "На согласованном объёме данных начни сверку в 18:45 и зафиксируй момент готовности списка расхождений. В учебной истории доступно 15 минут. Отдельно проверь, попало ли в список заранее внесённое расхождение по одному месту.",
          followup: "Чтобы обещать срок, уточни число проданных билетов и правила учёта продаж, возникших во время сверки.",
        },
      ],
    },
  ];
  panel.classList.add("cap-interview");
  panel.innerHTML = `<h3>Какой вопрос задашь на интервью?</h3>
    <p>Это вымышленная беседа о покупке места A7. Выбери собеседника и спроси о его опыте.</p>
    <div class="model-toggle" role="group" aria-label="Собеседник"></div>
    <fieldset><legend>Вопрос собеседнику</legend><div class="cap-questions"></div></fieldset>
    <div class="cap-answer" aria-live="polite" aria-atomic="true"></div>`;
  const roles = panel.querySelector(".model-toggle");
  const questions = panel.querySelector(".cap-questions");
  const answer = panel.querySelector(".cap-answer");

  function button(text, handler) {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "btn secondary";
    element.textContent = text;
    element.onclick = handler;
    return element;
  }
  function entry(title, body) {
    const section = document.createElement("div");
    const heading = document.createElement("h4");
    const content = document.createElement("p");
    heading.textContent = title;
    content.textContent = body;
    section.append(heading, content);
    return section;
  }
  function ask(person, selected, questionButton) {
    for (const item of questions.children) item.setAttribute("aria-pressed", String(item === questionButton));
    const response = entry(person.role, "«" + selected.answer + "»");
    if (selected.check) {
      answer.replaceChildren(response, entry("Предложение для приёмки", selected.check), entry("Что ещё уточнить", selected.followup));
    } else {
      answer.replaceChildren(response, entry("Чего не хватает для проверки", selected.followup));
    }
  }
  function choose(person, index) {
    Array.from(roles.children).forEach((item, i) => item.setAttribute("aria-pressed", String(i === index)));
    questions.replaceChildren(...person.questions.map(question => {
      const control = button(question.ask, () => ask(person, question, control));
      control.setAttribute("aria-pressed", "false");
      return control;
    }));
    answer.replaceChildren();
  }
  people.forEach((person, index) => roles.append(button(person.role, () => choose(person, index))));
  choose(people[0], 0);
}
