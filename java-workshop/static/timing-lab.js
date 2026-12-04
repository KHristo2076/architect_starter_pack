"use strict";

(() => {
  function node(tag, value) {
    const element = document.createElement(tag);
    if (value !== undefined) element.textContent = value;
    return element;
  }

  function waterfall(measurement, previous) {
    const box = node("div", "");
    box.className = "timing-waterfall";
    const max = Math.max(...measurement.stages.map((s) => s.ms), 1);
    for (const stage of measurement.stages) {
      const row = node("div", "");
      row.className = "timing-row";
      const label = node("span", stage.label);
      label.className = "timing-label";
      const track = node("div", "");
      track.className = "timing-track";
      const bar = node("i", "");
      bar.style.width = Math.max(1.5, (100 * stage.ms) / max) + "%";
      bar.className = "timing-bar stage-" + stage.id;
      track.append(bar);
      const value = node("strong", stage.ms + " мс");
      value.className = "timing-value";
      row.append(label, track, value);
      if (previous) {
        const before = previous.stages.find((s) => s.id === stage.id);
        if (before && before.ms !== stage.ms)
          row.append(node("small", `было ${before.ms} мс`));
      }
      box.append(row);
    }
    const total = node("p", `Итого до первого байта: ${measurement.total_ms} мс`);
    total.className = "timing-total";
    box.append(total);
    if (previous && previous.total_ms !== measurement.total_ms)
      box.append(node("p", `Прошлый замер ${previous.run}: ${previous.total_ms} мс.`));
    return box;
  }

  window.bindTimingLab = function (root, initial) {
    root.innerHTML = `<h3>Лаборатория · медленный запрос по этапам</h3>
      <p>Модель замера воспроизводима: один сценарий и одни параметры дают один и тот же протокол.
      Выбери сценарий, измерь, затем измени один параметр и повтори запрос.</p>
      <div class="timing-controls">
        <label>Сценарий <select data-scenario></select></label>
        <label class="pg-toggle"><input type="checkbox" data-cache> DNS-кэш: адрес уже известен</label>
        <label class="pg-toggle"><input type="checkbox" data-keepalive> Keep-alive: повтор по живому соединению</label>
        <button class="btn dark" type="button" data-measure>Измерить запрос</button>
      </div>
      <div class="timing-story"></div>
      <div class="timing-result" aria-live="polite"></div>`;
    const select = root.querySelector("[data-scenario]");
    const cache = root.querySelector("[data-cache]");
    const keepAlive = root.querySelector("[data-keepalive]");
    const button = root.querySelector("[data-measure]");
    const story = root.querySelector(".timing-story");
    const area = root.querySelector(".timing-result");
    let previous = null;

    function syncStory() {
      const option = select.selectedOptions[0];
      story.textContent = option ? option.dataset.story : "";
      area.replaceChildren();
    }

    button.onclick = async () => {
      button.disabled = true;
      area.textContent = "Замеряем этапы…";
      try {
        const measurement = await api("/lab/timing/measure", "POST", {
          scenario: select.value,
          dnsCache: cache.checked,
          keepAlive: keepAlive.checked,
        });
        const sameScenario = previous && previous.scenario === measurement.scenario ? previous : null;
        const protocol = node("p",
          `Протокол ${measurement.run} · ${measurement.request} · DNS-кэш ${measurement.params.dnsCache ? "вкл" : "выкл"}, keep-alive ${measurement.params.keepAlive ? "вкл" : "выкл"}.`);
        protocol.className = "timing-protocol";
        area.replaceChildren(waterfall(measurement, sameScenario), protocol);
        for (const note of measurement.notes) area.append(node("p", note));
        previous = measurement;
      } catch (error) {
        area.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };

    select.onchange = syncStory;
    cache.onchange = () => area.replaceChildren();
    keepAlive.onchange = () => area.replaceChildren();
    (async () => {
      try {
        const data = await api("/lab/timing/scenarios");
        for (const scenario of data.scenarios) {
          const option = node("option", scenario.title);
          option.value = scenario.id;
          option.dataset.story = scenario.story;
          select.append(option);
        }
        if (initial && data.scenarios.some((s) => s.id === initial)) select.value = initial;
        syncStory();
      } catch (error) {
        story.textContent = error.message;
      }
    })();
  };
})();
