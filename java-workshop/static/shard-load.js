"use strict";

function mountShardLoad(panel) {
  panel.innerHTML = `<h3>Куда идут запросы к горячему концерту?</h3>
    <p>Четыре шарда обслуживают 1 200 чтений карточек мест в секунду. Запрос знает и концерт, и номер места. Остальные концерты дают ровный фон.</p>
    <label>Доля запросов к одному концерту <input type="range" min="0" max="100" step="5" value="80"></label>
    <div class="model-toggle"><button class="btn secondary" type="button" data-buckets="1">Ключ по концерту</button>
    <button class="btn secondary" type="button" data-buckets="4">Четыре группы мест</button></div>
    <div class="shard-bars"></div><output aria-live="polite"></output>
    <p class="shard-tradeoff"></p>`;
  const range = panel.querySelector("input");
  const buttons = [...panel.querySelectorAll("button")];
  const graph = panel.querySelector(".shard-bars");
  const meters = [];
  for (let i = 0; i < 4; i++) {
    const row = document.createElement("div");
    const label = document.createElement("span");
    label.textContent = "Шард " + (i + 1);
    const bar = document.createElement("meter");
    bar.max = 1200;
    bar.setAttribute("aria-label", label.textContent + ", запросов в секунду");
    const value = document.createElement("strong");
    row.append(label, bar, value);
    graph.append(row);
    meters.push({bar, value});
  }
  let buckets = 1;
  function draw() {
    const fraction = Number(range.value);
    const hot = 12 * fraction;
    const background = (1200 - hot) / 4;
    const traffic = meters.map((m, i) => {
      const n = background + (i < buckets ? hot / buckets : 0);
      m.bar.value = n;
      m.value.textContent = n;
      return n;
    });
    range.setAttribute("aria-valuetext", fraction + " процентов");
    for (const b of buttons) b.setAttribute("aria-pressed", Number(b.dataset.buckets) === buckets);
    panel.querySelector("output").textContent = fraction + "% запросов к концерту. Максимум на одном шарде — " + Math.max(...traffic) + " запросов/с.";
    panel.querySelector(".shard-tradeoff").textContent = buckets === 1 ?
      "Концерт целиком на первом шарде. На нём же можно посчитать все свободные места концерта одним запросом." :
      "Каждая группа мест на своём шарде. Здесь все четыре группы одинаково популярны. Для точного общего остатка нужен согласованный подсчёт по группам.";
  }
  range.oninput = draw;
  for (const b of buttons) b.onclick = () => { buckets = Number(b.dataset.buckets); draw(); };
  draw();
}
