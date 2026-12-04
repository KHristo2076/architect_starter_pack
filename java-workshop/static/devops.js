"use strict";

const devopsSourceLinks = [
  { title: "DevOps Roadmap", url: "https://github.com/milanm/DevOps-Roadmap", note: "Карта компетенций и инженерных областей" },
  { title: "90DaysOfDevOps", url: "https://github.com/TrainWithShubham/90DaysOfDevOps", note: "Ритм ежедневной практики и доказательств" },
  { title: "DevOps Exercises", url: "https://github.com/bregman-arie/devops-exercises", note: "Дополнительная самопроверка по оригинальным вопросам" },
  { title: "Kubernetes The Hard Way", url: "https://github.com/mustufa5689/kubernetes-the-hard-way", note: "Внутреннее устройство кластера; исторический снимок" },
];

function devopsResume() {
  let last = null;
  try { last = localStorage.getItem("byteclass-devops-last"); } catch {}
  return state.devopsLessons.find(l => l.id === last && !record(l.id).passed) ||
    state.devopsLessons.find(l => !record(l.id).passed) || state.devopsLessons[0];
}

function devopsProgram(id) {
  const done = countDone(state.devopsLessons);
  const pct = Math.round(100 * done / Math.max(1, state.devopsLessons.length));
  const next = devopsResume();
  const blocks = state.devopsBlocks.map((block, index) => {
    const groups = [...topicGroups(block.lessons)];
    const complete = countDone(block.lessons);
    const open = id ? block.id === id : index === 0;
    return `<details class="program-block devops-block" data-block="${esc(block.id)}" ${open ? "open" : ""}>
      <summary><span class="module-icon theme-${index % 5}">${icon(blockIcons[index % blockIcons.length])}</span><div><span class="block-no">Блок ${number(index + 1)} · ${esc(block.days)}</span><h3>${esc(block.title)}</h3></div>
      <span class="meta push" aria-label="Пройдено ${complete} из ${block.lessons.length}">${complete}/${block.lessons.length}</span>${icon("down", "chev")}</summary>
      <div class="program-body"><p>${esc(block.description)}</p><p class="grader-note"><strong>Этап:</strong> ${esc(block.stage)}. Источник структуры: <a class="text-link" href="${linkOut(block.sourceUrl)}" target="_blank" rel="noopener noreferrer">${esc(block.source)} ${icon("external")}</a></p>
      ${groups.map(([topic, lessons]) => `<section class="topic-group"><h4>${esc(topic)}</h4>${lessons.map(lessonRow).join("")}</section>`).join("")}</div></details>`;
  }).join("");
  const sources = devopsSourceLinks.map(source => `<a class="devops-source" href="${linkOut(source.url)}" target="_blank" rel="noopener noreferrer"><strong>${esc(source.title)} ${icon("external")}</strong><span>${esc(source.note)}</span></a>`).join("");
  return heading("DevOps-инженер", "90 занятий от Linux и сетей до безопасного GitOps-выпуска, SLO и восстановления. Каждый день заканчивается проверкой или доказательством практики.") +
    `<section class="devops-overview" aria-label="Обзор курса"><div><span class="block-no">Локальный стенд · без обязательного облака</span><h2>От команды к работающей системе</h2><p>Ты будешь не только читать о Kubernetes и CI/CD. Ты сломаешь безопасный учебный стенд, найдёшь причину, выпустишь исправление и докажешь восстановление.</p><a class="btn primary" href="${pathTo(next)}">${icon("play")}${done ? "Продолжить курс" : "Начать с первого занятия"}</a></div><div class="devops-progress"><strong>${pct}%</strong><span>${done} из ${state.devopsLessons.length} занятий</span>${bar(pct)}<small>18 блоков · 36 лабораторных · сквозной Notes API</small></div></section>
    <div class="devops-outcomes"><span>Linux и сети</span><span>Docker и OCI</span><span>GitHub Actions и GitLab CI</span><span>Kubernetes и Hard Way</span><span>Terraform и Ansible</span><span>OpenTelemetry и SRE</span><span>Helm и Argo CD</span></div>
    <div class="group-title"><h2>Программа по дням</h2><p>Раскрой блок. Лаборатория сохраняет чек-лист и доказательства, но не выдаёт самопроверку за автоматический запуск внешнего стенда.</p></div><div class="program-list">${blocks}</div>
    <section class="devops-sources"><h2>Основа курса</h2><p>Материалы написаны заново как единый маршрут. Репозитории задают покрытие, ритм и дополнительную практику; устаревшие версии Hard Way не используются как современный production-рецепт.</p><div class="devops-source-grid">${sources}</div></section>`;
}

function devopsLessonView(l, tab) {
  const block = state.devopsBlocks[l.blockIndex];
  const local = block.lessons.findIndex(item => item.id === l.id);
  const type = l.kind === "lab" ? "Лаборатория с доказательством" : l.kind === "cases" ? "Таблица решений" : "Проверка понимания";
  return `<div class="section-intro"><span class="module-icon theme-${l.blockIndex % 5}">${icon(blockIcons[l.blockIndex % blockIcons.length])}</span><a class="text-link" href="#devops/${esc(block.id)}">Блок ${number(l.blockIndex + 1)} · ${esc(block.title)}</a></div>
    ${heading(l.title, l.lead)}<div class="meta"><span class="inline">${icon("book")}День ${l.day} из 90</span><span class="inline">${icon(l.kind === "lab" ? "terminal" : "bulb")}${type}</span></div>
    <div class="study-tabs"><a class="study-tab ${tab === "theory" ? "active" : ""}" href="${pathTo(l)}">${icon("book")}Теория</a><a class="study-tab ${tab === "practice" ? "active" : ""}" href="${pathTo(l, "practice")}">${icon("terminal")}Практика</a></div>
    <div class="lesson-layout"><div>${tab === "practice" ? practice(l) : theory(l)}</div><aside class="study-side"><h2>Занятия блока</h2>${lessonNavigation(block, l)}</aside></div>`;
}

function labDraft(draft) {
  try {
    const value = JSON.parse(draft);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}

function labFields(lesson, draft) {
  const value = labDraft(draft);
  const checks = Array.isArray(value.checks) ? value.checks : [];
  return `<fieldset class="lab-criteria"><legend>Чек-лист самопроверки</legend>${lesson.labCriteria.map((criterion, index) => `<label class="lab-check"><input type="checkbox" data-lab-check="${index}" ${checks.includes(index) ? "checked" : ""}><span>${esc(criterion)}</span></label>`).join("")}</fieldset>
    <label class="lab-field" for="lab-evidence">Доказательство: ссылка на commit или подробный sanitized-протокол<textarea id="lab-evidence" rows="6" maxlength="16000" placeholder="Что запустил, какой результат получил, где находится commit/отчёт? Не вставляй секреты.">${esc(value.evidence || "")}</textarea><small>Минимум 80 символов. Платформа сохраняет доказательство, но не запускает внешний стенд автоматически.</small></label>
    <label class="lab-field" for="lab-reflection">Сбой, причина или граница решения<textarea id="lab-reflection" rows="4" maxlength="8000" placeholder="Что сломалось, какое наблюдение помогло и где решение перестанет работать?">${esc(value.reflection || "")}</textarea><small>Минимум 40 символов. Недостаточно написать «всё работает».</small></label>`;
}

function bindLabFields(lesson) {
  const evidence = document.querySelector("#lab-evidence");
  const reflection = document.querySelector("#lab-reflection");
  const update = () => {
    const checks = [...document.querySelectorAll("[data-lab-check]:checked")].map(input => Number(input.dataset.labCheck));
    edit(lesson, JSON.stringify({ evidence: evidence.value, reflection: reflection.value, checks }));
  };
  evidence.oninput = update;
  reflection.oninput = update;
  for (const input of document.querySelectorAll("[data-lab-check]")) input.onchange = update;
}
