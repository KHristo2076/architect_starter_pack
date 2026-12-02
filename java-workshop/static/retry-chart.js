"use strict";

function mountRetryChart(panel) {
  panel.innerHTML = `<h3>Двенадцать касс получили ошибку одновременно</h3>
    <p>Посмотри, сколько повторов попадёт в каждые 10 мс. Все кассы делают ровно одну дополнительную попытку.</p>
    <div class="model-toggle"><button type="button" class="btn secondary" data-jitter="off">Пауза 80 мс</button>
    <button type="button" class="btn secondary" data-jitter="on">Разброс от 0 до 80 мс</button></div>
    <div class="retry-bins" aria-live="polite"></div>`;
  const bars = panel.querySelector(".retry-bins");
  function show(jitter) {
    // Один воспроизводимый пример выборки full jitter. Пустая корзина тоже видна.
    const times = jitter ? [4,7,12,22,25,26,38,47,51,53,64,76] : Array(12).fill(80);
    bars.replaceChildren();
    for (let left = 0; left <= 80; left += 10) {
      const n = times.filter(ms => ms >= left && ms < left + 10).length;
      const row = document.createElement("div");
      const label = document.createElement("span");
      label.textContent = left + "–" + (left + 9) + " мс";
      const bar = document.createElement("i");
      bar.style.width = (100 * n / times.length) + "%";
      const count = document.createElement("strong");
      count.textContent = String(n);
      row.append(label,bar,count);
      bars.append(row);
    }
    for (const button of panel.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String((button.dataset.jitter === "on") === jitter));
  }
  for (const button of panel.querySelectorAll("button"))
    button.onclick = () => show(button.dataset.jitter === "on");
  show(false);
}
