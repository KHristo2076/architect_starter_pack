"use strict";
// A hash route identifies the block, lesson and open tab, including on reload.
const main = document.querySelector("#main");
const sidebar = document.querySelector("#sidebar");
const menu = document.querySelector("#menu-toggle");
const shade = document.querySelector("#shade");
const state = {
  blocks: [],
  devopsBlocks: [],
  curriculum: [],
  lessons: [],
  devopsLessons: [],
  aiPythonCourse: null,
  aiRoadmap: null,
  aiBlocks: [],
  aiLessons: [],
  subjects: {},
  progress: {},
  hydrated: false,
};
document.querySelector(".skip").addEventListener("click", (event) => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView();
});
const working = new Set();
const runResults = new Map();
const inputs = new Map();
const drafts = new Map();
const saveTimers = new Map();
const saveQueues = new Map();
const icons = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5-9-5Zm0 4 9 5 9-5M3 16l9 5 9-5"/>',
  terminal:
    '<rect x="2.5" y="4" width="19" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h4"/>',
  books: '<path d="M4 4h4v16H4zm5 0h4v16H9zm6 2 4-1 4 14-4 1z"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>',
  external:
    '<path d="M14 4h6v6m0-6-9 9m-1-8H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  coffee:
    '<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Zm12 1h2a2.5 2.5 0 0 1 0 5h-2M3 21h16M7 3v3m4-4v4"/>',
  branch:
    '<circle cx="6" cy="5" r="2"/><circle cx="18" cy="7" r="2"/><circle cx="6" cy="19" r="2"/><path d="M6 7v10m0-2h4a8 8 0 0 0 8-6"/>',
  box: '<path d="m3 7 9-5 9 5v10l-9 5-9-5V7Zm0 0 9 5 9-5m-9 5v10M7 5l9 5"/>',
  network:
    '<rect x="8" y="2" width="8" height="6" rx="1"/><rect x="2" y="16" width="7" height="5" rx="1"/><rect x="15" y="16" width="7" height="5" rx="1"/><path d="M12 8v4H5.5v4M12 12h6.5v4"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v7c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  vector: '<path d="M4 3v17h17M7 16 18 5m-6 0h6v6"/>',
  regression: '<path d="M3 3v18h18M6 16 20 6"/><circle cx="7" cy="12" r="1"/><circle cx="13" cy="14" r="1"/><circle cx="18" cy="4" r="1"/>',
  neurons: '<circle cx="4" cy="6" r="2"/><circle cx="4" cy="18" r="2"/><circle cx="13" cy="5" r="2"/><circle cx="13" cy="17" r="2"/><circle cx="21" cy="11" r="2"/><path d="m6 6 5-1M5 8l7 7M6 18l5-1m4-11 4 4m-4 6 4-4"/>',
  wave: '<path d="M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4"/>',
  vision: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  sliders: '<path d="M4 6h10m4 0h2M4 12h2m4 0h10M4 18h7m4 0h5"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="13" cy="18" r="2"/>',
  speech: '<path d="M4 4h16v12H9l-5 4V4Zm4 4h8m-8 4h5"/>',
  distribution: '<path d="M3 20h18M3 17c5 0 5-13 9-13s4 13 9 13"/>',
  cluster: '<circle cx="6" cy="7" r="2"/><circle cx="4" cy="14" r="1.5"/><circle cx="10" cy="12" r="1.5"/><circle cx="16" cy="15" r="2"/><circle cx="20" cy="19" r="1.5"/><circle cx="18" cy="8" r="1.5"/>',
  gauge:
    '<path d="M3 17a9 9 0 1 1 18 0M12 14l5-6M5 13h2m5-9v2m6 7h2"/><circle cx="12" cy="15" r="2"/>',
  book: '<path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v14c-4-1-7 0-9 2-2-2-5-3-9-2V4Zm9 2v14"/>',
  play: '<path d="m7 4 12 8-12 8V4Z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  checked: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  circle: '<circle cx="12" cy="12" r="8"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5m-4-13-3 18"/>',
  file: '<path d="M5 3h9l5 5v13H5V3Zm9 0v5h5M8 13h8m-8 4h6"/>',
  bulb: '<path d="M8 15a6 6 0 1 1 8 0l-1 3H9l-1-3Zm2 6h4"/>',
  cap: '<path d="m2 8 10-5 10 5-10 5-10-5Zm4 2v6c4 3 8 3 12 0v-6m4-2v7"/>',
  keyboard:
    '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M5 9h1m2 0h1m2 0h1m2 0h1m2 0h1M5 12h1m2 0h1m2 0h1m2 0h1m2 0h1M7 15h10"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 3h.01"/>',
};
const blockIcons = ["coffee", "branch", "box", "network", "gauge"];
const courseTitle = "От Java до архитектора";
const upcomingCourses = [
  {
    id: "devops",
    title: "DevOps-инженер",
    cover: "course-devops.webp",
    description: "Linux, контейнеры, CI/CD и Kubernetes. От первой сборки до выпуска и эксплуатации сервиса.",
  },
  {
    id: "ai",
    title: "AI-инженер",
    cover: "course-ai.webp",
    description: "Python, данные и инженерные инструменты на практике. Собери свой первый воспроизводимый AI-проект.",
  },
];
const courseStages = [
  { id: "java", title: "Основы Java", firstBlock: "java-start" },
  { id: "backend", title: "Бэкенд на Java и Spring", firstBlock: "http-and-rest" },
  { id: "distributed", title: "Архитектура и распределённые системы", firstBlock: "architecture-decisions" },
  { id: "production", title: "Нагрузка, эксплуатация и защита проекта", firstBlock: "load-resilience" },
  { id: "advanced", title: "Углублённая архитектура", firstBlock: "masters-design" },
];
const pageTitles = {
  home: "Курсы",
  program: "Программа курса",
  devops: "DevOps-инженер",
  ai: "AI-инженер",
  "neural-networks": "Нейросети с нуля",
  "nlp-transformers": "NLP и Transformers",
  "llm-training": "LLM: обучение и адаптация",
  "vision-generative": "Компьютерное зрение и генеративные модели",
  "multimodal-audio": "Мультимодальные и голосовые системы",
  "llm-rag": "LLM-приложения и RAG",
  "ai-math": "Математика для машинного обучения",
  "ai-data-ml": "Данные и классическое машинное обучение",
  practice: "Моя практика",
  books: "Книжная полка",
};
function icon(name, cls = "") {
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${icons[name] || icons.book}</svg>`;
}
function esc(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function linkOut(url) {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? esc(parsed.href) : "#";
  } catch {
    return "#";
  }
}
function number(n) {
  return String(n).padStart(2, "0");
}
function plural(n, singular, few, many) {
  return n % 10 === 1 && n % 100 !== 11
    ? singular
    : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
      ? few
      : many;
}
function lessonsLabel(n) {
  return `${n} ${plural(n, "урок", "урока", "уроков")}`;
}
function blocksLabel(n) {
  return `${n} ${plural(n, "блок", "блока", "блоков")}`;
}
function record(id) {
  return state.progress[id] || {};
}
function countDone(lessons) {
  return lessons.filter((l) => record(l.id).passed).length;
}
function bar(value, cls = "") {
  return `<div class="bar ${cls}" aria-hidden="true"><i style="width:${value}%"></i></div>`;
}
function route() {
  const [view = "home", id = "", tab = "theory", originTab] = (
    location.hash.slice(1) || "home"
  ).split("/");
  if (view === "masters") return { view: "program", id: id || "advanced", tab };
  return { view, id, tab, originTab };
}
function pathTo(l, tab = "theory") {
  const view = (l.course === "ai" || state.subjects[l.course]) ? "ai-lesson" : l.course === "devops" ? "devops-lesson" : "lesson";
  return `#${view}/${encodeURIComponent(l.id)}/${tab}`;
}
function moduleIcon(i) {
  return `<span class="module-icon theme-${i % 5}">${icon(state.blocks[i]?.id === "postgresql" ? "database" : blockIcons[i % 5])}</span>`;
}
const aiTopicIcons = {
  "ai-python-tooling": ["code", 0], "ai-math": ["vector", 1], "ai-data-ml": ["regression", 2],
  "rag-app": ["code", 0], "rag-index": ["database", 2], "rag-retrieval": ["network", 1],
  "rag-reader": ["books", 3], "rag-production": ["gauge", 4],
  "mm-signal": ["wave", 4], "mm-speech": ["speech", 1], "mm-encoders": ["layers", 0],
  "mm-documents": ["file", 3], "mm-service": ["network", 2],
  "cv-image": ["vision", 2], "cv-recognition": ["grid", 3], "cv-latent": ["layers", 0],
  "cv-diffusion": ["distribution", 1], "cv-scene": ["box", 4],
  "llm-corpus": ["database", 2], "llm-adapt": ["sliders", 1], "llm-preferences": ["branch", 3],
  "llm-measure": ["gauge", 0], "llm-release": ["cap", 4],
  "nlp-text": ["speech", 3], "nlp-vectors": ["vector", 1], "nlp-attention": ["neurons", 0],
  "nlp-architectures": ["layers", 2], "nlp-decoder": ["terminal", 4],
  "nn-signals": ["sliders", 0], "nn-forward": ["neurons", 3], "nn-gradients": ["branch", 1],
  "nn-training": ["regression", 2], "nn-workbench": ["box", 4],
  "neural-networks": ["neurons", 0], "nlp-transformers": ["speech", 3],
  "llm-training": ["sliders", 1], "vision-generative": ["vision", 2], "multimodal-audio": ["wave", 4],
  "llm-rag": ["books", 3], "agent-harness": ["branch", 2], "claude-code": ["terminal", 1],
  "mcp-skills": ["box", 0], "multi-agent": ["network", 4],
  "ai-production-safety": ["gauge", 2], "ai-capstone": ["cap", 0],
  m01: ["terminal", 0], m02: ["branch", 1], m03: ["layers", 2], m04: ["code", 3],
  m05: ["bulb", 4], m06: ["box", 0], m07: ["file", 1], m08: ["grid", 2],
  m09: ["branch", 3], m10: ["terminal", 4], m11: ["book", 0], m12: ["network", 1],
  m13: ["gauge", 2], m14: ["box", 3],
  observations: ["vector", 0], "linear-maps": ["grid", 1], uncertainty: ["distribution", 2],
  compression: ["layers", 3], calculus: ["sliders", 4], model: ["regression", 0],
  dataset: ["database", 2], validation: ["checked", 0], linear: ["regression", 1],
  classification: ["branch", 3], neighbors: ["cluster", 4], trees: ["network", 2],
  unlabeled: ["distribution", 1], release: ["cap", 0],
};
function aiTopicIcon(id) {
  const [name, theme] = aiTopicIcons[id] || ["book", 0];
  return `<span class="module-icon theme-${theme}" aria-hidden="true">${icon(name)}</span>`;
}
function lastLesson() {
  try {
    return localStorage.getItem("byteclass-last");
  } catch {
    return null;
  }
}
function resume() {
  const last = lastLesson();
  return (
    state.lessons.find((l) => l.id === last && !record(l.id).passed) ||
    requiredLessons().find((l) => !record(l.id).passed) ||
    state.lessons.find((l) => !record(l.id).passed) ||
    state.lessons[0]
  );
}
function setMenu(open) {
  document.body.classList.toggle("menu-open", open);
  menu.setAttribute("aria-expanded", String(open));
  shade.hidden = !open;
  sidebar.inert = window.matchMedia("(max-width: 720px)").matches && !open;
}
window
  .matchMedia("(max-width: 720px)")
  .addEventListener("change", () => setMenu(false));
menu.innerHTML = icon("menu");
menu.onclick = () => setMenu(menu.getAttribute("aria-expanded") !== "true");
shade.onclick = () => setMenu(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !shade.hidden) {
    setMenu(false);
    menu.focus();
  }
});
function nav(view, label, glyph, active) {
  return `<a class="nav-item ${active ? "active" : ""}" ${active ? 'aria-current="page"' : ""} href="#${view}">${icon(glyph)}${label}</a>`;
}
function shell(current, lesson) {
  const subject = state.subjects[lesson?.course || current];
  const ai = subject || current === "ai" || lesson?.course === "ai";
  const devops = current === "devops" || current === "devops-lesson" || lesson?.course === "devops";
  const available = subject ? subject.lessons : ai ? state.aiLessons : devops ? state.devopsLessons : state.lessons;
  const done = countDone(available),
    pct = Math.round((100 * done) / Math.max(1, available.length));
  sidebar.innerHTML = `<a href="#home" class="brand" aria-label="Байткласс, главная"><img src="/assets/mark.svg" alt="">Байткласс</a>
    <p class="side-label">Обучение</p><nav class="nav-group" aria-label="Обучение">${nav("home", pageTitles.home, "grid", current === "home")}${nav("devops", pageTitles.devops, "network", current === "devops" || current === "devops-lesson")}${nav("ai", pageTitles.ai, "code", ai)}${nav("practice", pageTitles.practice, "terminal", current === "practice")}</nav>
    <p class="side-label">Материалы</p><nav class="nav-group" aria-label="Материалы">${nav("books", pageTitles.books, "books", current === "books")}<a class="nav-item external" href="https://roadmap.sh/software-architect" target="_blank" rel="noopener noreferrer">${icon("map")}Карта архитектора${icon("external")}</a></nav>
    <div class="side-tail"><div class="side-progress"><div class="bar-label">${subject ? "Прогресс курса" : ai ? "Прогресс по Python" : "Прогресс курса"}<strong>${pct}%</strong></div>${bar(pct)}<p>${ai ? `Уроки · ${done}/${available.length}` : `Пройдено ${done} из ${available.length} уроков`}</p></div>
    <div class="profile"><span class="avatar">${icon("user")}</span><div><strong>Мой профиль</strong><small>Личный курс</small></div></div></div>`;
  const label = lesson ? lesson.title : pageTitles[current] || "Урок";
  const currentTitle = current === "program" ? courseTitle : current === "devops" ? pageTitles.devops : label;
  const parentPath = subject ? `#ai-course/${subject.id}` : ai ? "#ai-course/ai-python-tooling" : lesson?.course === "devops" ? "#devops" : "#program";
  document.title = `${currentTitle} · Байткласс`;
  document.querySelector("#crumb").innerHTML =
    `${icon("grid")}<a href="#home" class="base">Мастерская</a><span class="slash">/</span>${lesson ? `<a class="parent" href="${parentPath}">Курс</a><span class="slash">/</span>` : ""}<span class="current">${esc(label)}</span>`;
  setMenu(false);
}
function heading(title, desc = "") {
  return `<div class="page-heading"><h1 class="page-title">${esc(title)}</h1>${desc ? `<p class="page-desc">${esc(desc)}</p>` : ""}</div>`;
}
function courseCard(course, actions) {
  return `<article class="course-card" data-cover="${esc(course.id)}" aria-labelledby="course-${esc(course.id)}">
    <div class="course-card-art"><img src="/assets/${esc(course.cover)}" alt=""></div>
    <div class="course-card-body"><h2 id="course-${esc(course.id)}">${esc(course.title)}</h2><p>${esc(course.description)}</p>
      ${actions || '<div class="course-card-footer"><span class="course-planned">В планах</span></div>'}
    </div></article>`;
}
function home() {
  const next = resume();
  const started = lastLesson() || state.lessons.some(l => l.id in state.progress);
  const devopsNext = devopsResume();
  const devopsStarted = state.devopsLessons.some(l => l.id in state.progress);
  const java = courseCard({
    id: "java",
    title: courseTitle,
    cover: "workshop-hero.webp",
    description: "Java, Spring и высоконагруженные системы на примере билетной кассы TicketFlow.",
  }, `<div class="course-card-footer">
    <div class="course-card-meta">${blocksLabel(courseBlocks().length)} · ${lessonsLabel(state.lessons.length)}</div>
    <div class="course-card-actions"><a class="btn primary" href="#program" aria-label="Открыть курс «${courseTitle}»">Открыть курс</a>
    <a class="text-link" href="${pathTo(next)}">${started ? "Продолжить" : "Первый урок"}</a></div></div>`);
  const upcoming = upcomingCourses.map(course => courseCard(course, course.id === "ai" ? `<div class="course-card-footer">
    <div class="course-card-actions"><a class="btn primary" href="#ai" aria-label="Открыть AI-инженер">Открыть обучение</a></div></div>` : `<div class="course-card-footer">
    <div class="course-card-meta">${blocksLabel(state.devopsBlocks.length)} · ${lessonsLabel(state.devopsLessons.length)}</div>
    <div class="course-card-actions"><a class="btn primary" href="#devops" aria-label="Открыть курс «DevOps-инженер»">Открыть курс</a>
    <a class="text-link" href="${pathTo(devopsNext)}">${devopsStarted ? "Продолжить" : "Первый урок"}</a></div></div>`)).join("");
  return heading(pageTitles.home) + `<div class="course-catalog">${java}${upcoming}</div>`;
}
function aiCatalog() {
  const groups = state.aiRoadmap.stages.map(group => {
    const cards = group.courses.map(course => {
      const ready = course.id === state.aiPythonCourse.id || Boolean(state.subjects[course.id]);
      const title = esc(course.title);
      return `<article class="ai-roadmap-card">
        <div class="ai-roadmap-title">${aiTopicIcon(course.id)}<h3>${ready ? `<a href="#ai-course/${esc(course.id)}"><span>${title}</span>${icon("chevron")}</a>` : title}</h3></div>
        <p>${esc(course.description)}</p>
        ${ready ? "" : '<small>В плане</small>'}
      </article>`;
    }).join("");
    return `<section class="ai-roadmap-group"><h2>${esc(group.title)}</h2><p>${esc(group.description)}</p>
      <div class="ai-roadmap-grid">${cards}</div></section>`;
  }).join("");
  return heading("AI-инженер") + groups;
}

function aiLinks(items) {
  return items.map(item => `<a class="text-link" href="${linkOut(item.url)}" target="_blank" rel="noopener noreferrer">${esc(item.title)} ${icon("external")}</a>`).join("");
}

function aiList(items, tag = "ul") {
  return `<${tag}>${items.map(item => `<li>${esc(item)}</li>`).join("")}</${tag}>`;
}

function aiPythonCoursePage(openModule = "") {
  const course = state.aiPythonCourse;
  const next = state.aiLessons.find(l => !record(l.id).passed);
  const started = state.aiLessons.some(l => l.id in state.progress);
  function renderModule(id) {
    const block = state.aiBlocks.find(item => item.id === id);
    const module = course.modules.find(item => item.id === id);
    const done = countDone(block.lessons);
    const groups = [...topicGroups(block.lessons)].map(([topic, lessons]) =>
      `<section class="topic-group"><h4>${esc(topic)}</h4>${lessons.map(lessonRow).join("")}</section>`).join("");
    return `<details class="course-stage ai-module" id="module-${esc(id)}" ${openModule === id ? "open" : ""}>
      <summary>${aiTopicIcon(block.id)}<div><h3>${esc(block.title)}</h3><span>${lessonsLabel(block.lessons.length)} · ${done} пройдено</span></div>${icon("down", "push chev")}</summary>
      <div class="course-stage-content">
        <p class="ai-module-outcome">${esc(module.artifact)}</p>${groups}
        <details class="ai-lab-disclosure ai-module-topics"><summary>Термины и справочные темы</summary>${aiList(module.lessons)}</details>
        <details class="ai-lab-disclosure ai-module-topics"><summary>Практика в своём проекте</summary>
          ${aiList(module.lab.task)}<h4>Самопроверка</h4>${aiList(module.lab.checks)}
          ${module.lab.files ? module.lab.files.map(file => `<a class="text-link" href="${esc(file.url)}" download>${esc(file.title)}</a>`).join(" ") : ""}
          <p>${aiLinks([module.lab.reading])}</p></details>
        ${record(course.id + "/" + block.id).passed ? "<small>Ранее отмечено вручную</small>" : ""}
      </div></details>`;
  }

  const stages = course.stages.map(stage =>
    `<section class="ai-python-stage"><div class="group-title"><h2>${esc(stage.title)}</h2></div>
      <p>${esc(stage.description)}</p>
      <div class="course-stages">${stage.modules.map(renderModule).join("")}</div>
    </section>`).join("");
  const project = state.aiLessons.at(-1);
  const files = course.capstone.files.map(file => `<a class="text-link" href="${esc(file.url)}" download>${esc(file.title)}</a>`).join("");
  return `<a class="text-link" href="#ai">К программе AI-инженера</a>
    ${heading(course.title, course.summary)}
    <div class="ai-course-actions">${next ? `<a class="btn primary" href="${pathTo(next)}">${started ? "Продолжить обучение" : "Начать обучение"}</a>` : "Все уроки пройдены"}
    <a class="btn secondary" href="${pathTo(project, "practice")}">К итоговому проекту</a>
    <span class="meta">${state.aiBlocks.length} модулей · ${lessonsLabel(state.aiLessons.length)}</span></div>
    <div class="ai-course-actions"><a class="btn secondary" href="#ai-lab/notebook">${icon("code")}Ноутбук Python</a>
    <a class="btn secondary" href="#ai-lab/terminal">${icon("terminal")}Учебный терминал</a></div>
    ${stages}
    <section class="ai-capstone"><h2>${esc(course.capstone.title)}</h2>
    <p>В браузере можно собрать и проверить Python CLI. Для локального запуска скачай наборы данных и скрипт приёмки.</p>
    <div class="ai-source-links">${files}</div></section>
    <details class="ai-sources"><summary>Источники и книги</summary><div class="ai-source-links">${aiLinks(course.sources)}</div></details>`;
}

const subjectLabs = {
  "llm-rag": {route: "rag-lab", title: "Лаборатория RAG", glyph: "books", mount: mountRagLab},
  "multimodal-audio": {route: "multimodal-lab", title: "Поиск по звуку и тексту", glyph: "wave", mount: mountMultimodalLab},
  "vision-generative": {route: "vision-lab", title: "Лаборатория диффузии", glyph: "vision", mount: mountVisionLab},
  "llm-training": {route: "llm-lab", title: "Лаборатория адаптации", glyph: "sliders", mount: mountLlmLab},
  "neural-networks": {route: "neural-lab", title: "Лаборатория нейросети", glyph: "neurons", mount: mountNeuralLab},
  "nlp-transformers": {route: "nlp-lab", title: "Лаборатория внимания", glyph: "speech", mount: mountAttentionLab},
};

function subjectLabLink(id, lesson, tab) {
  const lab = subjectLabs[id];
  if (!lab) return "";
  const suffix = lesson ? `/${encodeURIComponent(lesson.id)}/${tab}` : "";
  return `<a class="btn secondary" href="#${lab.route}${suffix}">${icon(lab.glyph)}${lab.title}</a>`;
}

function aiLessonView(lesson, tab) {
  const subject = state.subjects[lesson.course];
  const block = (subject ? subject.blocks : state.aiBlocks)[lesson.blockIndex];
  const index = block.lessons.findIndex(item => item.id === lesson.id);
  const contract = lesson.contract ? `<details class="hints" open><summary>Контракт Workbench</summary>${aiList(lesson.contract)}</details>` : "";
  const tool = Object.entries(pythonWorkspaceModes).find(([, view]) => view.module === block.id);
  return `<div class="section-intro">${aiTopicIcon(block.id)}<a class="text-link" href="#ai-course/${subject?.id || "ai-python-tooling"}/${esc(block.id)}">Модуль ${number(lesson.blockIndex + 1)} · ${esc(block.title)}</a></div>
    ${heading(lesson.title, lesson.lead)}
    <div class="meta"><span class="inline">${icon("book")}Урок ${index + 1} из ${block.lessons.length}</span><span class="inline">${icon(lesson.kind === "python" ? "terminal" : "bulb")}${lesson.kind === "python" ? "Практика Python" : subject ? "Разбор задачи" : "Разбор с запуском Python"}</span></div>
    <div class="study-tabs"><a class="study-tab ${tab === "theory" ? "active" : ""}" href="${pathTo(lesson)}">${icon("book")}Теория</a><a class="study-tab ${tab === "practice" ? "active" : ""}" href="${pathTo(lesson, "practice")}">${icon("terminal")}Практика</a></div>
    ${subjectLabs[lesson.course] ? `<div class="ai-course-actions">${subjectLabLink(lesson.course, lesson, tab)}</div>` : ""}
    ${tool ? `<div class="ai-course-actions"><a class="btn secondary" href="#ai-lab/${tool[0]}/${encodeURIComponent(lesson.id)}/${tab}">${tool[1].title}</a></div>` : ""}
    <div class="lesson-layout"><div>${contract}${tab === "practice" ? practice(lesson) : theory(lesson)}</div>
    <aside class="study-side"><h2>Уроки модуля</h2>${lessonNavigation(block, lesson)}</aside></div>`;
}
function lessonRow(l) {
  return `<a class="lesson-row" href="${pathTo(l)}">${icon(record(l.id).passed ? "checked" : editorTypes[l.kind] ? "terminal" : "bulb", record(l.id).passed ? "done" : "")}<span>${esc(l.title)}</span></a>`;
}
function previewParent(id) {
  return state.curriculum.find(block => block.previewBlock === id);
}
function courseBlocks() {
  return state.blocks.filter(block => !previewParent(block.id));
}
function requiredLessons() {
  return state.lessons.filter(lesson => !previewParent(state.blocks[lesson.blockIndex].id));
}
function previewFor(block) {
  const id = state.curriculum.find(item => item.id === block.id)?.previewBlock;
  return state.blocks.find(item => item.id === id);
}

function topicGroups(lessons) {
  const groups = new Map();
  for (const lesson of lessons) {
    const title = lesson.topic || "Уроки блока";
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(lesson);
  }
  return groups;
}

function availableProgram(b, i, open) {
  const groups = [...topicGroups(b.lessons)];
  const last = b.lessons.at(-1);
  const intro = previewFor(b);
  const lessons = b.lessons.concat(intro?.lessons || []);
  return `<details class="program-block" data-block="${esc(b.id)}" ${open ? "open" : ""}>
    <summary>${b.track === "masters" ? masterIcon(b, i) : moduleIcon(state.blocks.indexOf(b))}<div><span class="block-no">Блок ${number(i + 1)}</span><h3>${esc(b.title)}</h3></div>
      <span class="meta push">${countDone(lessons)}/${lessons.length}</span>${icon("down", "chev")}</summary>
    <div class="program-body"><p>${esc(b.description)}</p>${b.track === "masters" ? mastersBlockIntro(b) : ""}<a class="text-link milestone" href="${pathTo(last, "practice")}">${icon("terminal")}Сразу к итоговой задаче</a>
    ${groups.map(([topic, lessons]) => `<section class="topic-group"><h4>${esc(topic)}</h4>${lessons.map(lessonRow).join("")}</section>`).join("")}${intro ? `<section class="topic-group"><h4>Дополнительные вводные разборы</h4>${intro.lessons.map(lessonRow).join("")}</section>` : ""}</div></details>`;
}

function plannedProgram(b, i, open) {
  const preview = state.blocks.find((x) => x.id === b.previewBlock);
  return `<details class="program-block" data-block="${esc(b.id)}" ${open ? "open" : ""}>
    <summary>${moduleIcon(i)}<div><span class="block-no">Блок ${number(i + 1)} · ${preview ? "Есть вводные разборы" : "План"}</span><h2>${esc(b.title)}</h2></div>${icon("down", "push chev")}</summary>
    <div class="program-body"><p><strong>Итог блока.</strong> ${esc(b.outcome)}</p>
    ${preview ? `<section class="topic-group preview-lessons"><h3>Вводные уроки уже открыты</h3>${preview.lessons.map(lessonRow).join("")}</section>` : ""}
    ${b.topics.map((t) => `<section class="topic-group"><h3>${esc(t.title)}</h3><ol class="outline-lessons">${t.lessons.map((title) => `<li>${esc(title)}</li>`).join("")}</ol></section>`).join("")}
    <a class="text-link" href="${linkOut(b.source)}" target="_blank" rel="noopener noreferrer">Источник для блока ${icon("external")}</a></div></details>`;
}

function program(id) {
  const live = courseBlocks();
  const original =
    { "java-model": "java-start", "java-logic": "java-start" }[id] || id;
  const target = previewParent(original)?.id || original;
  const planned = state.curriculum.filter(
    (item) => !live.some((block) => block.id === item.id),
  );
  const exams = live
    .filter((b) => b.id === "java-start" || b.id === "java-core-2")
    .map((b, i) => {
      const final = b.lessons.at(-1);
      return `<a class="btn secondary" href="${pathTo(final, "practice")}">${icon("terminal")}Итог Core ${i + 1}</a>`;
    })
    .join("");
  const stages = courseStages.map(stage => ({ ...stage, blocks: [] }));
  let active = stages[0];
  for (const [index, block] of live.entries()) {
    active = stages.find(stage => stage.firstBlock === block.id) || active;
    active.blocks.push({ block, index });
  }
  const outline = stages.filter(stage => stage.blocks.length).map(stage => {
    const lessons = stage.blocks.flatMap(({ block }) => block.lessons.concat(previewFor(block)?.lessons || []));
    const open = stage.id === target || stage.blocks.some(({ block }) => block.id === target);
    return `<details class="course-stage" data-stage="${stage.id}" ${open ? "open" : ""}>
      <summary><div><h2>${stage.title}</h2><span>${blocksLabel(stage.blocks.length)} · ${lessonsLabel(lessons.length)}</span></div>
      <span class="meta push" aria-label="Пройдено ${countDone(lessons)} из ${lessons.length}">${countDone(lessons)}/${lessons.length}</span>${icon("down", "chev")}</summary>
      <div class="course-stage-content">${stage.id === "java" && exams ? `<div class="exam-links">${exams}</div>` : ""}
      <div class="program-list">${stage.blocks.map(({ block, index }) => availableProgram(block, index, block.id === target)).join("")}</div>
      ${stage.id === "advanced" ? mastersSources() : ""}</div></details>`;
  }).join("");
  return heading(courseTitle, "Раскрой этап и выбери блок. Можно идти по порядку или сразу перейти к нужной теме.") +
    `<div class="course-stages">${outline}</div>` +
    (planned.length ? `<div class="group-title"><h2>Блоки в плане</h2></div>
    <div class="program-list">${planned.map((b, i) => plannedProgram(b, i + live.length, b.id === target)).join("")}</div>` : "");
}

function lessonNavigation(block, current) {
  const groups = [...topicGroups(block.lessons)];
  return groups
    .map(
      ([title, items]) =>
        `<details class="study-topic" ${items.some((l) => l.id === current.id) ? "open" : ""}><summary>${esc(title)}</summary>${items.map((l) => `<a class="side-lesson ${l.id === current.id ? "active" : ""}" href="${pathTo(l)}">${icon(record(l.id).passed ? "checked" : "circle")}<span>${esc(l.title)}</span></a>`).join("")}</details>`,
    )
    .join("");
}

function myPractice() {
  const tracked = state.lessons.concat(state.devopsLessons, state.aiLessons, ...Object.values(state.subjects).map(s => s.lessons)).filter(
    (l) => l.id in state.progress || drafts.has(l.id),
  );
  const content = tracked.length
    ? `<div class="solutions">${tracked
        .map((l) => {
          const r = record(l.id);
          const courseIcon = (l.course === "ai" || state.subjects[l.course]) ? icon("code") : l.course === "devops" ? `<span class="module-icon theme-3">${icon("network")}</span>` : moduleIcon(l.blockIndex);
          return `<a class="solution" href="${pathTo(l, "practice")}">${courseIcon}<div><strong>${esc(l.title)}</strong><p>${r.attempts ? `Попыток: ${r.attempts} · Лучший результат ${r.score}/100` : "Черновик решения"}</p></div>${icon(r.passed ? "checked" : "file", `push ${r.passed ? "done" : ""}`)}</a>`;
        })
        .join("")}</div>`
    : `<div class="empty-state">${icon("terminal")}<h2>Здесь появятся твои решения</h2><p class="body-text">Открой урок и попробуй изменить программу. Твой черновик и результаты проверок сохранятся здесь.</p><a class="btn primary" href="${pathTo(resume())}">${icon("play")}Открыть урок</a></div>`;
  return heading(pageTitles.practice) + content;
}
function books() {
  const groups = new Map();
  for (const l of state.lessons.concat(state.devopsLessons)) {
    const r = l.reading;
    if (!r) continue;
    const group = groups.get(r.book) || { r, lessons: [] };
    group.lessons.push(l);
    groups.set(r.book, group);
  }
  return (
    heading(
      pageTitles.books,
      "Книги и справочники, по которым составлены выжимки. Выбери тему, чтобы прочитать её разбор в уроке.",
    ) +
    `<div class="shelf">${[...groups.values()].map(({ r, lessons }, i) => `<article class="library-card theme-${i % 5}"><span class="module-icon">${icon("books")}</span><h2>${esc(r.book)}</h2><p>${esc(r.author)}</p><div class="book-lessons">${lessons.map((l) => `<a href="${pathTo(l)}/reading">${esc(l.title)}</a>`).join("")}</div></article>`).join("")}</div>`
  );
}
const javaWords =
  /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\/[^\n]*|\b(?:public|class|static|void|new|if|else|for|while|return|int|long|String|boolean|true|false|import|private|try|catch|throw|final|this|package|record)\b|\b\d+(?:\.\d+)?\b)/g;
function highlight(code) {
  return String(code)
    .split(javaWords)
    .map((token, i) => {
      if (i % 2 === 0) return esc(token);
      const cls = token.startsWith("//")
        ? "comment"
        : /^["']/.test(token)
          ? "str"
          : /^\d/.test(token)
            ? "num"
            : "key";
      return `<span class="tok-${cls}">${esc(token)}</span>`;
    })
    .join("");
}
function reading(r, anchor = "reading", level = "h2") {
  if (!r) return "";
  const quote = r.quote
    ? `<blockquote cite="${linkOut(r.url)}"><span lang="en">${esc(r.quote)}</span><small>В переводе · ${esc(r.translation)}</small></blockquote>`
    : "";
  return `<aside class="reading" id="${esc(anchor)}"><div class="book-heading">${icon("books")}<${level}>Конспект источника</${level}></div>${quote}<p>${esc(r.takeaway)}</p><cite>${esc(r.author)} · ${esc(r.book)}</cite><a class="text-link" href="${linkOut(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.chapter)} ${icon("external")}</a></aside>`;
}
const editorTypes = {
  python: {file: "main.py", runtime: "Python 3.12", label: "Практика Python", title: "Напиши программу"},
  java: {
    file: "Main.java",
    runtime: "Java 21",
    label: "Практика Java",
    title: "Напиши программу",
  },
  sql: {
    file: "query.sql",
    runtime: "PostgreSQL 17",
    label: "Практика SQL",
    title: "Напиши запрос",
  },
  openapi: {
    file: "operation.json",
    runtime: "OpenAPI 3.1",
    label: "Практика OpenAPI",
    title: "Опиши операцию бронирования",
  },
  junit: {
    file: "TicketOfficeTest.java",
    runtime: "JUnit Jupiter",
    label: "Практика JUnit",
    title: "Напиши тесты",
  },
  proto: {
    file: "booking.proto",
    runtime: "proto3",
    label: "Практика Protobuf",
    title: "Измени схему сообщения",
  },
  k6: {
    file: "load-profile.js",
    runtime: "k6",
    label: "Практика k6",
    title: "Собери профиль нагрузки",
  },
};
function attachmentLink(lesson) {
  const attachment = lesson.attachment;
  if (!attachment || !/^\/assets\/(?:devops-labs\/)?[a-zA-Z0-9_-]+\.(zip|json|md)$/.test(attachment.url))
    return "";
  return `<a class="btn secondary" href="${esc(attachment.url)}" download>${icon("file")}${esc(attachment.label)}</a>`;
}
function mountVersionTrace(figure) {
  const steps = [
    {first: "Репетиция · v0", second: "Репетиция · v0", stored: "Репетиция · v0",
     caption: "Обе вкладки открыли одну карточку и запомнили одну версию."},
    {first: "Джаз · v1", second: "Репетиция · v0", stored: "Джаз · v1",
     caption: "Первая вкладка сохранила «Джаз». База увеличила версию. Вторая вкладка ещё показывает старую карточку."},
    {first: "Джаз · v1", second: "Блюз · 409", stored: "Джаз · v1",
     caption: "Вторая вкладка отправила «Блюз» с версией 0. Сервер обнаружил версию 1 и отклонил изменение."},
    {first: "Джаз · v1", second: "Джаз · v1", stored: "Джаз · v1",
     caption: "После повторного чтения обе вкладки видят сохранённое название."}
  ];
  figure.innerHTML = `<figcaption>Одна бронь в двух вкладках</figcaption><div class="version-cards">
    <div><small>Вкладка Анны · 1</small><strong data-field="first"></strong></div>
    <div><small>Вкладка Анны · 2</small><strong data-field="second"></strong></div>
    <div><small>PostgreSQL</small><strong data-field="stored"></strong></div></div>
    <p aria-live="polite"></p><div class="version-controls"><button type="button" class="btn secondary" data-back>Назад</button>
    <span></span><button type="button" class="btn secondary" data-next>Дальше</button></div>`;
  let index = 0;
  const back = figure.querySelector("[data-back]");
  const next = figure.querySelector("[data-next]");
  function show() {
    const step = steps[index];
    for (const field of figure.querySelectorAll("[data-field]"))
      field.textContent = step[field.dataset.field];
    figure.querySelector("p").textContent = step.caption;
    figure.querySelector(".version-controls span").textContent = `Шаг ${index + 1} из ${steps.length}`;
    back.disabled = index === 0;
    next.disabled = index === steps.length - 1;
  }
  back.onclick = () => { index--; show(); };
  next.onclick = () => { index++; show(); };
  show();
}
function lessonLabLink(lesson) {
  const sre = {trace: "Открыть HTTP-трассу", event: "Проследить событие Kafka", slo: "Проверить бюджет ошибок", restore: "Восстановить учебную кассу"};
  const delivery = {identity: "Сравнить две сборки", rollout: "Провести пробный выпуск", migration: "Проверить возврат кассы"};
  const capstone = {order: "Проверить покупку билета", load: "Измерить чтение брони", migration: "Провести перенос Jira → Eva", defense: "Открыть свою защиту"};
  const lab = [
    [capstone, lesson.capLab, 18776],
    [delivery, lesson.deliveryLab, 18775],
    [sre, lesson.sreLab, 18774],
  ].find(([names, experiment]) => Object.hasOwn(names, experiment));
  if (!lab) return "";
  const [names, experiment, port] = lab;
  return `<a class="btn secondary" href="http://127.0.0.1:${port}/#${experiment}" target="_blank" rel="noopener">${names[experiment]}</a>`;
}

function theory(l, readingAnchor = "reading") {
  const level = readingAnchor === "reading" ? "h2" : "h3";
  const chapters = l.theory
    .map(
      (s, i) =>
        `<section class="story-section"><${level}>${esc(s.title)}</${level}><p>${esc(s.text)}</p>${s.diagram?.length ? `<div class="flow" aria-label="Схема">${s.diagram.map((v, j) => `${j ? icon("chevron") : ""}<span class="flow-node">${esc(v)}</span>`).join("")}</div>` : ""}${s.code ? `<div class="codebox"><pre><code>${highlight(s.code)}</code></pre></div>` : ""}${s.lab ? '<div class="math-experiment"></div>' : ""}${s.localDataset ? `<a class="text-link" href="${esc(s.localDataset)}" download>Скачать набор чтений · JSON</a>` : ""}${s.checkpoint ? `<p><strong>${esc(s.checkpoint.question)}</strong></p><details class="hints"><summary>Сверить рассуждение</summary><p>${esc(s.checkpoint.answer)}</p></details>` : ""}${s.reference ? `<a class="text-link" href="${linkOut(s.reference.url)}" target="_blank" rel="noopener noreferrer">${esc(s.reference.label)} ${icon("external")}</a>` : ""}${l.id === "scale-stampede" && i === 0 ? '<div class="arch-model stampede-model"></div>' : ""}${l.id === "cap-interview" && i === 0 ? '<div class="arch-model cap-interview"></div>' : ""}${l.id === "ship-image" && i === 0 ? '<div class="arch-model delivery-model"></div>' : ""}${l.id === "sre-signals" && i === 0 ? '<div class="arch-model sre-signals"></div>' : ""}${l.id === "perf-little" && i === 0 ? '<div class="arch-model perf-model"></div>' : ""}${l.id === "scale-hot" && i === 0 ? '<div class="arch-model shard-load"></div>' : ""}${l.id === "bpmn-timer" && i === 0 ? '<div class="arch-model booking-timer"></div>' : ""}${l.kafkaGroup && i === 0 ? '<div class="arch-model group-model"></div>' : ""}${l.retryChart && i === 0 ? '<div class="arch-model retry-chart"></div>' : ""}${l.archModel && i === 0 ? '<div class="arch-model"></div>' : ""}${l.id === "data-version" && i === 0 ? '<figure class="version-trace"></figure>' : ""}${l.pgIntro && i === 0 ? '<div id="seat-identity"></div>' : ""}${l.networkFlight && i === 0 ? '<div id="network-flight"></div>' : ""}${l.id === "hello-java" && i === 0 ? '<div id="first-run"></div>' : ""}</section>`,
    )
    .join("");
  const example = l.course === "ai" && l.kind === "choice"
    ? '<div class="lesson-actions"><button class="btn secondary" id="ai-example">Запустить пример</button></div><div id="ai-example-output" aria-live="polite"></div>' : "";
  const furtherReading = l.furtherReading?.length
    ? `<details class="ai-sources"><summary>Статьи и документация по теме</summary><div class="ai-source-links">${aiLinks(l.furtherReading)}</div></details>` : "";
  return `<div class="lesson-box">${chapters}${example}</div>${reading(l.reading, readingAnchor, level)}<div class="lesson-actions">${attachmentLink(l)}${lessonLabLink(l)}<a class="btn primary" href="${pathTo(l, "practice")}">${icon("terminal")}Перейти к практике</a></div>${furtherReading}`;
}
function valueFor(l) {
  return drafts.has(l.id)
    ? drafts.get(l.id)
    : (record(l.id).draft ?? l.starter ?? "");
}
function feedback(l, result) {
  if (!result) return "";
  const devops = l.course === "devops";
  const subject = state.subjects[l.course];
  const ai = subject || l.course === "ai";
  const currentBlock = subject ? subject.blocks[l.blockIndex] : ai ? state.aiBlocks[l.blockIndex] : devops ? state.devopsBlocks[l.blockIndex] : state.blocks[l.blockIndex];
  const preview = ai || devops ? null : previewParent(currentBlock.id);
  const sequence = subject ? subject.lessons : ai ? state.aiLessons : devops ? state.devopsLessons : preview ? currentBlock.lessons : requiredLessons();
  const next = sequence[sequence.findIndex(lesson => lesson.id === l.id) + 1];
  const returnPath = subject ? `#ai-course/${subject.id}` : ai ? "#ai-course/ai-python-tooling" : devops ? "#devops" : preview ? `#program/${preview.id}` : "#program";
  const returnText = "К программе курса";
  return `<section class="feedback ${result.passed ? "good" : ""}"><p class="feedback-caption">Последняя проверка</p><div class="feedback-title">${icon(result.passed ? "checked" : "bulb")}${result.passed ? "Решение принято" : "Разбор решения"}<span class="push">${Number(result.score)}/100</span></div><p>${esc(result.summary)}</p>${(result.checks || []).map((c) => `<details ${c.passed && editorTypes[l.kind] ? "" : "open"}><summary>${esc(c.name)} · ${c.passed ? "пройдено" : "нужна правка"}</summary><p class="result-detail">${esc(c.detail)}</p></details>`).join("")}${result.output ? `<h3 class="run-head">Вывод выполнения</h3><pre class="run-output">${esc(result.output)}</pre>` : ""}${result.passed ? `<div class="lesson-actions"><a class="btn primary" href="${next ? pathTo(next) : returnPath}">${icon(next ? "book" : "checked")}${next ? "Следующий урок" : returnText}</a></div>` : ""}</section>`;
}
function runOutput(result) {
  if (result?.ok === false && Array.isArray(result.columns))
    return `<p class="error-box">${esc(result.detail)}</p>`;
  if (result?.ok && Array.isArray(result.columns) && result.columns.length && Array.isArray(result.rows))
    return `<div class="run-head">${esc(result.detail)}</div>${pgTable(result.columns, result.rows)}`;
  return result
    ? `<div class="run-head">${esc(result.detail)}</div><pre class="run-output">${esc(result.output || "Пустой вывод")}</pre>`
    : "";
}
function codeEditorMarkup(editor) {
  return `<div class="editor-slot"><dialog class="editor" open aria-label="Редактор ${editor.file}"><div class="editor-head">${icon("code")}${editor.file}<small class="push">${editor.runtime}</small><button class="editor-window" type="button"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path class="editor-expand-icon" d="M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5"/><path class="editor-collapse-icon" d="M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4"/></svg><span>Развернуть</span></button></div><div class="edit-grid"><pre class="line-nums" aria-hidden="true"></pre><textarea aria-label="Редактор ${editor.file}" aria-describedby="code-keys" class="code-editor" id="source" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off" maxlength="48000"></textarea></div></dialog></div><p class="grader-note" id="code-keys">Enter продолжает отступ. Tab принимает подсказку или добавляет отступ. Shift+Tab уменьшает отступ. Чтобы выйти из редактора, нажми Esc, затем Tab.</p>`;
}
function practice(l) {
  const val = valueFor(l),
    editor = l.contract ? {...editorTypes[l.kind], file: "workbench.py"} : editorTypes[l.kind],
    busy = working.has(l.id);
  const subject =
    l.kind === "junit"
      ? `<details class="test-subject"><summary>Посмотреть проверяемый класс TicketOffice.java</summary><div class="codebox"><pre><code>${highlight(l.subject)}</code></pre></div></details>`
      : "";
  const standardInput =
    ["java", "python"].includes(l.kind)
      ? `<label class="field-label" for="stdin">Ввод для пробного запуска</label><textarea class="stdin" id="stdin" rows="2" maxlength="8000" spellcheck="false" placeholder="Если программе нужны данные, введи их здесь">${esc(inputs.get(l.id) ?? l.sampleInput ?? "")}</textarea>`
      : "";
  const fields = editor
    ? `${subject}${codeEditorMarkup(editor)}${standardInput}`
    : l.kind === "cases" ? caseFields(l, val)
    : l.kind === "lab" ? labFields(l, val)
    : l.kind === "pgddl" ? '<div class="pg-builder"></div>'
    : l.kind === "sequence" ? '<div id="http-sequence"></div>'
    : `<fieldset class="choice-list"><legend class="sr-only">Варианты ответа</legend>${l.options.map((o, i) => `<label class="choice"><input type="radio" name="choice" value="${i}" ${String(i) === val ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</fieldset>`;
  const activityTitle = l.activityTitle || editor?.title || ({cases: "Предскажи результат каждого случая", sequence: "Собери последовательность", pgddl: "Спроектируй таблицу кресел"}[l.kind] || "Разбери ситуацию");
  const springTool = l.springLab ? '<details class="test-subject"><summary>Лаборатория · отправить запрос в Spring MVC</summary><iframe class="spring-frame" title="HTTP-касса Spring Boot" loading="lazy" src="http://127.0.0.1:18767/"></iframe><a class="text-link" href="http://127.0.0.1:18767/" target="_blank" rel="noopener">Открыть кассу в отдельной вкладке</a></details>' : "";
  const timingTool = l.timingLab ? '<section class="timing-lab"></section>' : "";
  const pgTool = l.kind === "sql" ? pgCatalog(l, false) : l.pgLab ? '<section class="pg-tool pg-experiment"></section>' : "";
  const levelNames = {1: "Разобраться", 2: "Реализовать", 3: "Найти причину", 4: "Защитить решение"};
  const levelNote = l.level
    ? `<div class="meta"><span class="inline">${icon("layers")}Уровень ${l.level} · ${levelNames[l.level] || ""}</span>${l.skill ? `<span class="inline">${icon("bulb")}${esc(l.skill)}</span>` : ""}</div>`
    : "";
  return `<div class="lesson-box">${levelNote}<h2 class="practice-heading">${activityTitle}</h2><p class="body-text">${esc(l.task)}</p>${l.attachment || l.sreLab || l.deliveryLab || l.capLab ? `<div class="lesson-actions">${attachmentLink(l)}${lessonLabLink(l)}</div>` : ""}${l.httpLab ? window.httpLabPanel(l.httpLab) : ""}${l.bookingLab ? '<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18768/" target="_blank" rel="noopener">Открыть журнал броней</a></div>' : ""}${l.rpcLab ? `<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18769/#${encodeURIComponent(l.rpcLab)}" target="_blank" rel="noopener">Открыть стенд gRPC</a></div>` : ""}${l.perfLab ? `<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18773/#${encodeURIComponent(l.perfLab)}" target="_blank" rel="noopener">Открыть нагрузочную лабораторию</a></div>` : ""}${l.scaleLab ? `<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18772/#${encodeURIComponent(l.scaleLab)}" target="_blank" rel="noopener">Открыть лабораторию каталога</a></div>` : ""}${l.processLab ? '<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18771/" target="_blank" rel="noopener">Открыть процесс бронирования</a></div>' : ""}${l.kafkaLab ? '<div class="lesson-actions"><a class="btn secondary" href="http://127.0.0.1:18770/" target="_blank" rel="noopener">Открыть журнал продаж Kafka</a></div>' : ""}${springTool}${timingTool}${pgTool}${fields}${l.kind === "sql" ? '<p class="grader-note">Запуск покажет таблицу на учебных данных. Проверка сравнит названия колонок, строки и их порядок на нескольких наборах.</p>' : ""}${l.kind === "junit" ? '<p class="grader-note">Пробный запуск выполняет тесты на рабочей кассе. При проверке балл равен доле версий с ошибками, которые обнаружили твои тесты.</p>' : ""}<div class="practice-actions">${["python", "java", "junit", "sql"].includes(l.kind) ? `<button class="btn secondary" id="run" ${busy ? "disabled" : ""}>${icon("play")}${l.kind === "junit" ? "Запустить тесты" : l.kind === "sql" ? "Выполнить запрос" : "Запустить"}</button>` : ""}<button class="btn primary" id="check" ${busy ? "disabled" : ""}>${icon("check")}${busy ? "Выполняется…" : "Проверить решение"}</button><span class="save-state" id="save-state" role="status">${record(l.id).draft !== undefined ? "Черновик сохранён" : ""}</span></div><div id="practice-error" role="alert"></div><div id="run-output" aria-live="polite">${runOutput(runResults.get(l.id))}</div>${l.hints?.length ? `<details class="hints"><summary>Подсказки к задаче</summary><ol>${l.hints.map((h) => `<li>${esc(h)}</li>`).join("")}</ol></details>` : ""}<div id="feedback" aria-live="polite">${feedback(l, record(l.id).feedback)}</div></div>`;
}
function lessonView(l, tab) {
  const b = state.blocks[l.blockIndex];
  const graduate = b.track === "masters";
  const parent = previewParent(b.id);
  const blockNumber = courseBlocks().indexOf(b);
  const local = b.lessons.findIndex((x) => x.id === l.id);
  return `<div class="section-intro">${graduate ? masterIcon(b, blockNumber) : moduleIcon(l.blockIndex)}<a class="text-link" href="#program/${parent?.id || b.id}">${parent ? "Дополнительные уроки" : "Блок " + number(blockNumber + 1)} · ${esc(b.title)}</a></div>${heading(l.title, l.lead)}<div class="meta"><span class="inline">${icon("book")}Урок ${local + 1} из ${b.lessons.length}</span><span class="inline">${icon(editorTypes[l.kind] ? "code" : "bulb")}${editorTypes[l.kind]?.label || ({cases: "Таблица решений", sequence: "Схема обмена", pgddl: "Конструктор таблицы"}[l.kind] || "Разбор ситуации")}</span></div>
    ${graduate && tab === "theory" ? `<a class="text-link master-reading-link" href="#seminar/${b.id}/${l.id}">${icon("books")}Читать в конспекте блока</a>` : ""}
    <div class="study-tabs"><a class="study-tab ${tab === "theory" ? "active" : ""}" href="${pathTo(l)}">${icon("book")}Теория</a><a class="study-tab ${tab === "practice" ? "active" : ""}" href="${pathTo(l, "practice")}">${icon("terminal")}Практика</a></div>
    <div class="lesson-layout${graduate ? " graduate-lesson" : ""}"><div>${tab === "practice" ? practice(l) : theory(l)}${tab === "practice" && b.id === "masters-capstone" ? '<section class="lesson-box dossier" id="masters-dossier" aria-labelledby="dossier-title"></section>' : ""}</div><aside class="study-side"><h2>Уроки блока</h2>${lessonNavigation(b, l)}</aside></div>`;
}
async function api(url, method = "GET", data) {
  const response = await fetch(url, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined,
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("Сайт не получил ответ от учебного сервера.");
  }
  if (!response.ok)
    throw new Error(result.error || "Не удалось выполнить запрос.");
  return result;
}
function updateStatus(l, message) {
  if (route().id === l.id) {
    const status = document.querySelector("#save-state");
    if (status) status.textContent = message;
  }
}
function save(l) {
  clearTimeout(saveTimers.get(l.id));
  saveTimers.delete(l.id);
  const val = drafts.get(l.id);
  if (val === undefined) return saveQueues.get(l.id) || Promise.resolve();
  const prev = saveQueues.get(l.id) || Promise.resolve();
  const write = prev
    .catch(() => {})
    .then(async () => {
      await api("/api/draft", "PUT", { lessonId: l.id, draft: val });
      state.progress[l.id] = { ...record(l.id), draft: val };
      if (drafts.get(l.id) === val) updateStatus(l, "Черновик сохранён");
    });
  saveQueues.set(l.id, write);
  write.catch(() => updateStatus(l, "Черновик ещё не сохранён"));
  return write;
}
function edit(l, value) {
  drafts.set(l.id, value);
  updateStatus(l, "Сохраняем…");
  clearTimeout(saveTimers.get(l.id));
  saveTimers.set(
    l.id,
    setTimeout(() => save(l), 250),
  );
}
async function evaluate(l, mode) {
  if (working.has(l.id)) return;
  const usesDraft = l.kind !== "choice",
    val = valueFor(l);
  const current = () =>
    ["lesson", "ai-lesson", "devops-lesson"].includes(route().view) &&
    route().id === l.id &&
    route().tab === "practice";
  const notice = (msg) => {
    if (current())
      document.querySelector("#practice-error").innerHTML = msg
        ? `<p class="error-box">${esc(msg)}</p>`
        : "";
  };
  if (!usesDraft && (val === "" || val == null)) {
    notice("Выбери вариант ответа.");
    return;
  }
  working.add(l.id);
  notice("");
  const lock = (on) => {
    if (current()) {
      for (const btn of document.querySelectorAll("#run,#check"))
        btn.disabled = on;
    }
  };
  lock(true);
  const action = document.getElementById(mode);
  const original = action.innerHTML;
  action.textContent = mode === "run" ? "Запускаем…" : "Проверяем…";
  try {
    if (saveTimers.has(l.id)) await save(l);
    else await saveQueues.get(l.id);
    if (mode === "run") {
      const res = await api("/api/run", "POST", {
        lessonId: l.id,
        code: val,
        input: inputs.get(l.id) ?? l.sampleInput ?? "",
      });
      runResults.set(l.id, res);
      if (current())
        document.getElementById("run-output").innerHTML = runOutput(res);
    } else {
      const payload = usesDraft ? { code: val } : { choice: Number(val) };
      const res = await api("/api/check", "POST", {
        lessonId: l.id,
        ...payload,
      });
      const previous = record(l.id);
      state.progress[l.id] = {
        ...previous,
        attempts: (previous.attempts || 0) + 1,
        score: Math.max(previous.score || 0, res.score),
        passed: previous.passed || res.passed,
        feedback: res,
        draft: drafts.get(l.id) ?? val,
      };
      if (current()) {
        const area = document.getElementById("feedback");
        area.innerHTML = feedback(l, res);
        area.scrollIntoView({ block: "nearest" });
        shell(route().view, l);
        const marker = document.querySelector(".side-lesson.active .icon");
        if (marker && record(l.id).passed)
          marker.outerHTML = icon("checked", "done");
      } else render(false);
    }
  } catch (error) {
    notice(error.message);
  } finally {
    working.delete(l.id);
    lock(false);
    if (current()) {
      document.getElementById("check").innerHTML =
        icon("check") + "Проверить решение";
      if (mode === "run" && action.isConnected) action.innerHTML = original;
    }
  }
}
function caseFields(lesson, draft) {
  let selected;
  try { selected = JSON.parse(draft); } catch { selected = {}; }
  return `<div class="pg-picks${lesson.adr ? " adr-picks" : ""}">${lesson.cases.map(item =>
    `<label>${esc(item.label)}<select data-case="${esc(item.id)}"><option value="">Выбери результат</option>
      ${(item.options || lesson.outcomes).map((value, i) => `<option value="${i}" ${selected?.[item.id] === i ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></label>`
  ).join("")}</div>${lesson.protoBuilder ? '<div class="codebox"><pre><code id="schema-preview" aria-label="Собранное сообщение Protobuf"></code></pre></div>' : ""}${lesson.adr ? `<label class="adr-note">Твоё обоснование<textarea id="adr-note" rows="4" maxlength="4000" placeholder="Какой факт для тебя решающий и почему?">${esc(typeof selected?.note === "string" ? selected.note : "")}</textarea></label>
    <p class="grader-note">Балл учитывает согласованность выбранных пунктов. Свободный текст сохраняется для обсуждения на ревью.</p>
    <button class="btn secondary" id="adr-export" type="button">Скачать свой ADR (.md)</button>` : ""}`;
}

function bindPractice(l) {
  if (l.kind === "cases") {
    const selects = [...document.querySelectorAll("select[data-case]")];
    const note = document.querySelector("#adr-note");
    const schema = document.querySelector("#schema-preview");
    const refreshSchema = () => {
      if (!schema) return;
      const fields = selects.map((select, i) => select.value === "" ?
        "// " + l.cases[i].label : l.cases[i].options[Number(select.value)]);
      schema.textContent = 'syntax = "proto3";\n\nmessage Quote {\n  ' + fields.join("\n  ") + "\n}";
    };
    refreshSchema();
    const update = () => {
      const pairs = selects.filter(s => s.value !== "").map(s => [s.dataset.case, Number(s.value)]);
      const draft = Object.fromEntries(pairs);
      refreshSchema();
      if (note) draft.note = note.value;
      edit(l, JSON.stringify(draft));
    };
    for (const select of selects) select.onchange = update;
    if (note) {
      note.oninput = update;
      document.querySelector("#adr-export").onclick = () => exportArchitectureDecision(l, selects, note.value);
    }
  }
  if (l.kind === "lab") bindLabFields(l);
  if (l.kind === "sql") bindPgCatalog(document.querySelector(".pg-catalog"), l.pgMigration ? "price_migration" : "events");
  if (l.kind === "pgddl") bindPgBuilder(document.querySelector(".pg-builder"), l, valueFor(l), (value) => edit(l, value));
  if (l.pgLab === "plan") bindPgPlan(document.querySelector(".pg-experiment"));
  if (l.pgLab === "race") bindPgRace(document.querySelector(".pg-experiment"));
  if (l.httpLab) window.bindHttpLab(document.querySelector(".http-lab"), l.httpLab);
  if (l.timingLab) window.bindTimingLab(document.querySelector(".timing-lab"), l.timingLab === true ? null : l.timingLab);
  if (l.kind === "sequence")
    window.bindHttpSequence(document.querySelector("#http-sequence"), l.steps, valueFor(l), (value) => edit(l, value));
  const editor = document.querySelector("#source");
  if (editor) {
    bindSourceEditor(editor, valueFor(l), l.kind, value => edit(l, value), () => evaluate(l, "check"));
    const run = document.getElementById("run");
    if (run) run.onclick = () => evaluate(l, "run");
    const stdin = document.getElementById("stdin");
    if (stdin) stdin.oninput = (e) => inputs.set(l.id, e.target.value);
  } else
    for (const el of document.querySelectorAll("input[name=choice]"))
      el.onchange = () => edit(l, el.value);
  document.getElementById("check").onclick = () => evaluate(l, "check");
}
function render(scroll = true) {
  if (!state.hydrated) return;
  const { view, id, tab, originTab } = route();
  const labCourse = Object.keys(subjectLabs).find(key => subjectLabs[key].route === view);
  const lesson = view === "ai-lesson" ? (state.aiLessons.find(l => l.id === id) || Object.values(state.subjects).map(s => s.lessons.find(l => l.id === id)).find(Boolean)) : view === "devops-lesson"
    ? state.devopsLessons.find((l) => l.id === id)
    : state.lessons.find((l) => l.id === id);
  if (["ai-lesson", "lesson", "devops-lesson"].includes(view) && lesson) {
    try {
      if (lesson.course !== "ai" && !state.subjects[lesson.course]) localStorage.setItem(lesson.course === "devops" ? "byteclass-devops-last" : "byteclass-last", id);
    } catch {}
    const activeTab = tab === "practice" ? "practice" : "theory";
    shell(view, lesson);
    main.innerHTML = (lesson.course === "ai" || state.subjects[lesson.course]) ? aiLessonView(lesson, activeTab) : lesson.course === "devops" ? devopsLessonView(lesson, activeTab) : lessonView(lesson, activeTab);
    if (activeTab === "practice") {
      bindPractice(lesson);
      const panel = document.querySelector("#masters-dossier");
      if (panel) mountDossier(panel, state.blocks[lesson.blockIndex].lessons.findIndex(item => item.id === lesson.id));
    }
    else if (state.subjects[lesson.course] && lesson.theory.some(s => s.lab)) {
      const lab = lesson.theory.find(s => s.lab).lab;
      const panel = main.querySelector(".math-experiment");
      if (lab === "ragWindows") mountRagWindows(panel);
      else if (lab === "ragPack") mountRagPack(panel);
      else if (lab === "ragThreshold") mountRagThreshold(panel);
      else if (lab === "mmCtc") mountMmCtc(panel);
      else if (lab === "mmVoice") mountMmVoice(panel);
      else if (lab === "mmPage") mountMmPage(panel);
      else if (lab === "cvFilter") mountVisionFilter(panel);
      else if (lab === "cvVolume") mountVisionVolume(panel);
      else if (lab === "nlpBpe") mountBpeExperiment(panel);
      else mountMathExperiment(panel, lab);
    }
    else if (lesson.course === "ai" && lesson.kind === "choice") {
      const button = document.getElementById("ai-example");
      const output = document.getElementById("ai-example-output");
      button.onclick = async () => {
        button.disabled = true;
        output.textContent = "Выполняется…";
        try {
          output.innerHTML = runOutput(await api("/api/ai/example", "POST", {lessonId: lesson.id}));
        } catch (error) {
          output.textContent = error.message;
        } finally {
          button.disabled = false;
        }
      };
    }
    else if (lesson.id === "scale-stampede") mountStampede(document.querySelector(".stampede-model"));
    else if (lesson.id === "cap-interview") mountCapInterview(document.querySelector(".cap-interview"));
    else if (lesson.id === "ship-image") mountDeliveryModel(document.querySelector(".delivery-model"));
    else if (lesson.id === "sre-signals") mountSreSignals(document.querySelector(".sre-signals"));
    else if (lesson.id === "perf-little") mountPerfModel(document.querySelector(".perf-model"));
    else if (lesson.id === "scale-hot") mountShardLoad(document.querySelector(".shard-load"));
    else if (lesson.id === "bpmn-timer") mountBookingTimer(document.querySelector(".booking-timer"));
    else if (lesson.kafkaGroup) mountGroupModel(document.querySelector(".group-model"));
    else if (lesson.retryChart) mountRetryChart(document.querySelector(".retry-chart"));
    else if (lesson.archModel) mountArchitectureModel(document.querySelector(".arch-model"), lesson.archModel);
    else if (lesson.id === "data-version") mountVersionTrace(document.querySelector(".version-trace"));
    else if (lesson.pgIntro) bindSeatIdentity(document.querySelector("#seat-identity"));
    else if (lesson.networkFlight) window.mountNetworkFlight(document.querySelector("#network-flight"));
    else if (lesson.id === "hello-java")
      window.mountFirstRun?.(document.getElementById("first-run"));
  } else if (view === "seminar" && mastersBlocks().some(b => b.id === id)) {
    const block = mastersBlocks().find(b => b.id === id);
    shell("program");
    document.title = `${block.title} · ${courseTitle}`;
    main.innerHTML = mastersReader(block);
  } else if (view === "ai") {
    shell("ai");
    main.innerHTML = aiCatalog();
  } else if (view === "ai-course" && state.subjects[id]) {
    shell(id);
    main.innerHTML = subjectCoursePage(state.subjects[id], tab);
  } else if (view === "ai-course" && id === state.aiPythonCourse.id) {
    shell("ai");
    document.title = `${state.aiPythonCourse.title} · Байткласс`;
    main.innerHTML = aiPythonCoursePage(tab);
  } else if (labCourse) {
    const lab = subjectLabs[labCourse];
    shell(labCourse);
    document.title = lab.title + " · Байткласс";
    const origin = state.subjects[labCourse].lessons.find(l => l.id === id);
    lab.mount(main, origin, tab);
  } else if (view === "ai-lab" && Object.hasOwn(pythonWorkspaceModes, id)) {
    shell("ai");
    document.title = `${pythonWorkspaceModes[id].title} · Байткласс`;
    const origin = state.aiLessons.find(item => item.id === tab);
    const lessonTab = originTab === "practice" ? "practice" : "theory";
    const exitPath = origin ? pathTo(origin, lessonTab) : "#ai-course/ai-python-tooling";
    main.innerHTML = pythonWorkspace(id, origin, lessonTab, exitPath);
    const panel = main.querySelector("#python-workspace");
    if (id === "notebook") mountPythonNotebook(panel);
    else mountPythonTerminal(panel, exitPath);
  } else {
    const v = Object.hasOwn(pageTitles, view) ? view : "home";
    shell(v);
    main.innerHTML =
      v === "program"
        ? program(id)
        : v === "devops"
          ? devopsProgram(id)
        : v === "practice"
          ? myPractice()
          : v === "books"
            ? books()
            : home();
  }
  if (scroll) {
    window.scrollTo(0, 0);
    if (location.hash.endsWith("/reading"))
      document.getElementById("reading")?.scrollIntoView();
    if (view === "seminar" && tab !== "theory") {
      const chapter = document.getElementById("chapter-" + tab);
      chapter?.focus({preventScroll: true});
      chapter?.scrollIntoView({block: "start"});
    }
    if (view === "ai-course" && tab !== "theory") {
      const summary = document.getElementById("module-" + tab)?.querySelector("summary");
      summary?.focus({ preventScroll: true });
      summary?.scrollIntoView({ block: "start" });
    }
    if (view === "program" && id) {
      const target = main.querySelector(".program-block[open] > summary") ||
        main.querySelector(".course-stage[open] > summary");
      target?.scrollIntoView({ block: "nearest" });
    }
  }
}
window.addEventListener("hashchange", () => render());
sidebar.addEventListener("click", (e) => {
  if (e.target.closest("a")) setMenu(false);
});
window.addEventListener("pagehide", () => {
  for (const [id] of saveTimers) {
    const value = drafts.get(id);
    if (value !== undefined)
      fetch("/api/draft", {
        method: "PUT",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lessonId: id, draft: value }),
      }).catch(() => {});
  }
});
(async () => {
  try {
    const [course, devopsCourse, progress, curriculum, aiPythonCourse, aiRoadmap, aiProgram, mathProgram, mlProgram, neuralProgram, nlpProgram, llmProgram, cvProgram, mmProgram, ragProgram] = await Promise.all([
      api("/api/course"),
      api("/api/devops/course"),
      api("/api/progress"),
      api("/curriculum.json"),
      api("/ai-python-course.json"),
      api("/ai-roadmap.json"),
      api("/api/ai/course"),
      api("/api/ai/math"),
      api("/api/ai/ml"),
      api("/api/ai/nn"),
      api("/api/ai/nlp"),
      api("/api/ai/llm"),
      api("/api/ai/cv"),
      api("/api/ai/mm"),
      api("/api/ai/rag"),
    ]);
    state.curriculum = curriculum;
    state.aiPythonCourse = aiPythonCourse;
    state.aiRoadmap = aiRoadmap;
    for (const [id, program] of [["ai-math", mathProgram], ["ai-data-ml", mlProgram], ["neural-networks", neuralProgram], ["nlp-transformers", nlpProgram], ["llm-training", llmProgram], ["vision-generative", cvProgram], ["multimodal-audio", mmProgram], ["llm-rag", ragProgram]]) {
      const blocks = program.blocks;
      state.subjects[id] = {id, blocks, lessons: blocks.flatMap((block, blockIndex) =>
        block.lessons.map(l => ({...l, blockIndex})))};
    }
    state.aiBlocks = aiProgram.blocks;
    state.aiLessons = state.aiBlocks.flatMap((block, blockIndex) =>
      block.lessons.map(l => ({...l, blockIndex})));
    state.blocks = course.blocks;
    state.devopsBlocks = devopsCourse.blocks;
    state.progress = progress.lessons;
    state.lessons = state.blocks.flatMap((b, i) =>
      b.lessons.map((l) => ({ ...l, blockIndex: i })),
    );
    state.devopsLessons = state.devopsBlocks.flatMap((b, i) =>
      b.lessons.map((l) => ({ ...l, blockIndex: i })),
    );
    if (!state.lessons.length || !state.devopsLessons.length) throw Error("Материалы курса ещё загружаются.");
    state.hydrated = true;
    render();
  } catch (err) {
    main.innerHTML = `<p class="error-box">${esc(err.message)}</p><button class="btn secondary" id="retry">Повторить загрузку</button>`;
    document.getElementById("retry").onclick = () => location.reload();
  }
})();
