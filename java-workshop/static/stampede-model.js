"use strict";

function mountStampede(panel) {
  panel.innerHTML = `<h3>Восемь читателей открыли один концерт</h3>
    <p>Здесь источник — учебная функция JavaScript. Выбор режима очищает кэш и запускает сразу восемь чтений одного ключа. Ответ источника задержан до нажатия кнопки.</p>
    <div class="model-toggle" role="group" aria-label="Режим новой серии">
      <button type="button" class="btn secondary" data-mode="ordinary">Обычный cache-aside</button>
      <button type="button" class="btn secondary" data-mode="shared">Объединять промахи · single-flight</button>
    </div>
    <div class="group-workers"></div>
    <output aria-live="polite" aria-atomic="true"></output>
    <div class="model-toggle">
      <button type="button" class="btn secondary" data-finish>Завершить загрузку</button>
      <button type="button" class="btn secondary" data-warm>Прочитать из тёплого кэша</button>
    </div>`;

  const modes = [...panel.querySelectorAll("[data-mode]")];
  const finish = panel.querySelector("[data-finish]");
  const warm = panel.querySelector("[data-warm]");
  const output = panel.querySelector("output");
  const readers = panel.querySelector(".group-workers");
  let current;

  function draw(run, note) {
    readers.replaceChildren(...run.status.map((text, index) => {
      const card = document.createElement("div");
      const name = document.createElement("strong");
      const detail = document.createElement("span");
      name.textContent = "Читатель " + (index + 1);
      detail.textContent = text;
      card.append(name, detail);
      return card;
    }));
    output.textContent = "Вызовов источника: " + run.calls + ". " + note;
  }

  function start(mode) {
    // Release any previous run. Its waiting callbacks only update that run's state.
    if (current) current.release();
    const run = {calls: 0, status: [], cached: null, inFlight: null};
    current = run;
    const gate = new Promise(resolve => { run.release = resolve; });
    function load() {
      run.calls++;
      return gate.then(() => "1 место");
    }
    async function read(index) {
      if (run.cached !== null) return run.cached;
      let result;
      if (mode === "shared" && run.inFlight) {
        run.status[index] = "Ждёт общую загрузку";
        result = run.inFlight;
      } else {
        result = load();
        run.status[index] = "Запустил загрузку № " + run.calls;
        if (mode === "shared") run.inFlight = result;
      }
      run.cached = await result;
      run.status[index] = "Получил ответ · " + run.cached;
      return run.cached;
    }

    for (const button of modes)
      button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
    warm.disabled = true;
    finish.disabled = false;
    const requests = Array.from({length: 8}, (_, i) => read(i));
    draw(run, "Все восемь запросов ждут ответ. Кэш ещё пуст.");

    finish.onclick = async () => {
      finish.disabled = true;
      run.release();
      await Promise.all(requests);
      if (current !== run) return;
      run.inFlight = null;
      draw(run, "Ответ получили восемь читателей. Карточка теперь в кэше.");
      warm.disabled = false;
    };
    warm.onclick = async () => {
      warm.disabled = true;
      const available = await read(8);
      if (current === run)
        draw(run, "Девятый читатель получил «" + available + "» из кэша. Дополнительных загрузок: 0.");
    };
  }

  for (const button of modes) button.onclick = () => start(button.dataset.mode);
  start("ordinary");
}
