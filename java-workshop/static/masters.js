"use strict";

const mastersGuides = {
  "masters-design": { icon: "map", recall: ["arch-quality", "arch-adr"] },
  "masters-models": { icon: "branch", recall: ["arch-c4", "spring-bean-wiring"] },
  "masters-styles": { icon: "layers", recall: ["arch-modules", "arch-extract"] },
  "masters-distributed": { icon: "network", recall: ["rpc-deadline", "kafka-outbox"] },
  "masters-operations": { icon: "gauge", recall: ["scale-failover", "pg-price-expand-contract"] },
  "masters-channels": { icon: "network", recall: ["http-lost-response", "kafka-checkpoint"] },
  "masters-capstone": { icon: "cap", recall: ["arch-review", "kafka-idempotent"] },
};

function mastersBlocks() {
  return state.blocks.filter(block => block.track === "masters");
}

function masterIcon(block, index) {
  return `<span class="module-icon theme-${index % 5}">${icon(mastersGuides[block.id]?.icon || "cap")}</span>`;
}

function mastersBlockIntro(block) {
  const recall = (mastersGuides[block.id]?.recall || [])
    .map(id => state.lessons.find(l => l.id === id)).filter(Boolean);
  const links = recall.map(l => `<a href="${pathTo(l)}">${esc(l.title)}</a>`).join("");
  const introduction = (block.seminar || []).map(section =>
    `<h4>${esc(section.title)}</h4><p>${esc(section.text)}</p>`).join("");
  return `<a class="btn secondary master-read" href="#seminar/${esc(block.id)}">${icon("book")}Читать теорию блока целиком</a>
    ${introduction ? `<details class="master-intro"><summary>Введение в блок</summary>${introduction}</details>` : ""}
    ${links ? `<div class="master-recall"><strong>Повторить из предыдущих блоков</strong>${links}</div>` : ""}`;
}

function mastersSources() {
  return `<details class="masters-sources"><summary>Англоязычные материалы университетов</summary>
    <p>Уроки TicketFlow написаны по-русски. Здесь можно сопоставить их с лекциями и заданиями трёх программ.</p>
    <ul><li><strong>Munster Technological University</strong> · Роль архитектора, Spring и событийная интеграция. <a href="https://donnachaforde.github.io/lectures/" target="_blank" rel="noopener">Оглавление лекций</a> · <a href="https://github.com/donnachaforde/donnachaforde.github.io/tree/main/lectures/published" target="_blank" rel="noopener">Слайды на GitHub</a></li>
    <li><strong>University of Queensland</strong> · Архитектурные стили, облачная инфраструктура и защита проекта. <a href="https://csse6400.uqcloud.net/schedule/" target="_blank" rel="noopener">Занятия по неделям</a> · <a href="https://github.com/CSSE6400/software-architecture" target="_blank" rel="noopener">Материалы на GitHub</a></li>
    <li><strong>Georgia Tech</strong> · Моделирование и проектирование программных систем. <a href="https://omscs.gatech.edu/cs-6310-software-architecture-and-design" target="_blank" rel="noopener">Курс и видеолекции</a> · <a href="https://github.com/stevenxchung/OMSCS-Notes/tree/master/CS%206310%20-%20SA%26D" target="_blank" rel="noopener">Студенческие конспекты</a></li></ul></details>`;
}

function mastersReader(block) {
  const chapters = block.lessons.map(l => `<article id="chapter-${esc(l.id)}" class="master-chapter" tabindex="-1" aria-labelledby="title-${esc(l.id)}">
    <p class="master-topic">${esc(l.topic)}</p><h2 id="title-${esc(l.id)}">${esc(l.title)}</h2><p class="chapter-lead">${esc(l.lead)}</p>
    ${theory(l, "source-" + l.id)}</article>`).join("");
  return `<div class="master-reader"><a class="text-link" href="#program/${esc(block.id)}">${icon("cap")}К блоку курса</a>
    ${heading(block.title, block.description)}
    <nav class="reader-contents" aria-label="Оглавление блока"><h2>Содержание</h2><ol>
    ${block.lessons.map(l => `<li><a href="#seminar/${esc(block.id)}/${esc(l.id)}">${esc(l.title)}</a></li>`).join("")}</ol></nav>
    ${(block.seminar || []).map(s => `<section class="reader-intro"><h2>${esc(s.title)}</h2><p>${esc(s.text)}</p></section>`).join("")}
    ${chapters}<a class="btn secondary" href="#program/${esc(block.id)}">Вернуться к программе</a></div>`;
}

const dossierSections = [
  ["context", "Контекст и ограничения", "Кто принимает решение? Запиши измеримую цель, границы системы и инвариант продажи."],
  ["alternatives", "Альтернативы", "Сопоставь два реализуемых варианта по одним критериям. При каком условии изменится выбор?"],
  ["design", "Предлагаемая архитектура", "Назови владельцев данных, границы транзакций и путь запроса при частичном отказе."],
  ["evidence", "Доказательства", "Опиши эксперимент, метрику, окно наблюдения, порог успеха и полученный результат."],
  ["rollout", "Запуск и откат", "Задай этапы запуска, порог остановки, ответственного и способ проверить восстановление."],
  ["review", "Защита и пересмотр", "Зафиксируй возражение рецензента, ответ, остаточный риск и условие пересмотра ADR."],
];
const dossierDraft = {};
const dossierChanges = new Map();
let dossierQueue = Promise.resolve();
let dossierTimer;

function dossierStatus(message) {
  const status = document.querySelector("#dossier-status");
  if (status) status.textContent = message;
}

function saveDossier() {
  clearTimeout(dossierTimer);
  dossierQueue = dossierQueue.catch(() => {}).then(async () => {
    if (!dossierChanges.size) return;
    const patch = Object.fromEntries(dossierChanges);
    await api("/api/masters/dossier", "PUT", patch);
    for (const [field, value] of Object.entries(patch)) {
      if (dossierChanges.get(field) === value) dossierChanges.delete(field);
    }
    if (!dossierChanges.size) dossierStatus("Досье сохранено");
  });
  dossierQueue.catch(() => dossierStatus("Сохранение не удалось. Повтори его или скачай копию."));
  return dossierQueue;
}

function downloadDossier() {
  const sections = dossierSections.map(([field, label]) =>
    `## ${label}\n\n${dossierDraft[field]?.trim() || "Раздел пока не заполнен"}`);
  const url = URL.createObjectURL(new Blob([["# Архитектурное досье TicketFlow", ...sections].join("\n\n") + "\n"],
    { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "ticketflow-architecture-dossier.md";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function mountDossier(panel, current) {
  panel.innerHTML = '<h2 id="dossier-title">Архитектурное досье</h2><p role="status">Загружаем записи…</p>';
  try {
    await saveDossier().catch(() => {});
    const saved = await api("/api/masters/dossier");
    if (!panel.isConnected) return;
    Object.assign(dossierDraft, saved, Object.fromEntries(dossierChanges));
  } catch {
    if (!panel.isConnected) return;
    panel.innerHTML = '<h2 id="dossier-title">Архитектурное досье</h2><p role="alert">Не удалось загрузить записи.</p><button type="button" class="btn secondary">Повторить загрузку</button>';
    panel.querySelector("button").onclick = () => mountDossier(panel, current);
    return;
  }
  panel.innerHTML = `<h2 id="dossier-title">Архитектурное досье</h2><p>Собирай один документ по ходу шести занятий. Балл выше относится к проверочной задаче. Свой проект сверь с критериями защиты и скачай для ревью.</p>
    ${dossierSections.map(([field, label, prompt], i) => `<details class="dossier-section" ${i === current ? "open" : ""}>
      <summary>${esc(label)}</summary><label for="dossier-${field}">${esc(prompt)}</label>
      <textarea id="dossier-${field}" data-field="${field}" rows="5" maxlength="4000">${esc(dossierDraft[field] || "")}</textarea></details>`).join("")}
    <div class="lesson-actions"><button type="button" class="btn secondary" data-save>Сохранить досье</button>
    <button type="button" class="btn primary" data-export>${icon("file")}Скачать Markdown</button></div>
    <span id="dossier-status" class="save-state" role="status"></span>`;
  panel.addEventListener("input", e => {
    const field = e.target.dataset.field;
    if (!field) return;
    dossierDraft[field] = e.target.value;
    dossierChanges.set(field, e.target.value);
    dossierStatus("Сохраняем досье…");
    clearTimeout(dossierTimer);
    dossierTimer = setTimeout(saveDossier, 300);
  });
  panel.querySelector("[data-export]").onclick = downloadDossier;
  panel.querySelector("[data-save]").onclick = () => {
    if (dossierChanges.size) saveDossier();
    else dossierStatus("Изменения сохранены");
  };
}

window.addEventListener("pagehide", () => {
  if (dossierChanges.size) fetch("/api/masters/dossier", {
    method: "PUT", keepalive: true, headers: {"Content-Type": "application/json"},
    body: JSON.stringify(Object.fromEntries(dossierChanges)),
  }).catch(() => {});
});
