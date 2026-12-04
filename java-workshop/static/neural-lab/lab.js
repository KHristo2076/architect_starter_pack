"use strict";

const neuralInputs = [[0, 0], [1, 0], [0, 1], [1, 1]];
const neuralTargets = [0, 1, 1, 0];

function neuralNumber(value) {
  if (value !== 0 && (Math.abs(value) < 0.001 || Math.abs(value) >= 1e5)) return value.toExponential(2);
  return mathFmt(value);
}

function neuralBoundary(frame, selected) {
  const bytes = atob(frame.mask);
  // Each run of adjacent class-one cells becomes one rectangle in the SVG path.
  let regions = "";
  for (let row = 0; row < 32; row++) {
    let start = -1;
    for (let col = 0; col <= 32; col++) {
      const bit = row * 32 + col;
      const on = col < 32 && (bytes.charCodeAt(bit >> 3) & (128 >> (bit % 8)));
      if (on && start < 0) start = col;
      if (!on && start >= 0) {
        regions += 'M' + start + ' ' + row + 'h' + (col - start) + 'v1H' + start + 'Z';
        start = -1;
      }
    }
  }
  const marks = neuralInputs.map(([x, y], i) => {
    const cx = 40 + (x + 0.25) * 128, cy = 12 + (1.25 - y) * 128;
    return '<g transform="translate(' + cx + ' ' + cy + ')">' +
      (selected === i ? '<circle r="13" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="3 2"/>' : '') +
      '<circle r="8.5" fill="var(--paper)" stroke="var(--ink)"/><text y="3.7" text-anchor="middle">' + neuralTargets[i] + '</text></g>';
  }).join("");
  return '<svg viewBox="0 0 260 234" role="img" aria-label="Области прогнозов сети на плоскости двух датчиков">' +
    '<g transform="translate(40 12) scale(6)" shape-rendering="crispEdges"><rect width="32" height="32" class="nl-zero"/><path d="' + regions + '" class="nl-one"/></g>' +
    marks + '<text x="72" y="219">0</text><text x="200" y="219">1</text><text x="226" y="231">x₁</text><text x="21" y="176">0</text><text x="21" y="49">1</text><text x="8" y="18">x₂</text></svg>';
}

function parseNeuralFrames(payload) {
  const frames = JSON.parse(payload);
  const isFrame = (f, i) => f && Number.isSafeInteger(f.epoch) && f.epoch >= 0 &&
    (!i || f.epoch > frames[i - 1].epoch) && Number.isFinite(f.loss) && f.loss >= 0 &&
    Array.isArray(f.scores) && f.scores.length === 4 && f.scores.every(Number.isFinite) &&
    typeof f.mask === "string" && /^[A-Za-z0-9+/]{171}=$/.test(f.mask) &&
    (f.hidden === null || (Array.isArray(f.hidden) && f.hidden.length === 4 &&
      f.hidden.every(row => Array.isArray(row) && row.length <= 6 && row.every(Number.isFinite))));
  if (!Array.isArray(frames) || !frames.length || frames.length > 24 || !frames.every(isFrame))
    throw Error("Python вернул повреждённый снимок обучения.");
  return frames;
}

function neuralLoss(frames, selected) {
  const first = frames[0].epoch, last = frames.at(-1).epoch;
  const max = Math.max(...frames.map(frame => frame.loss)) || 1;
  const x = frame => 49 + 202 * ((frame.epoch - first) / (last - first || 1));
  const y = frame => 152 - 134 * (frame.loss / max);
  const points = frames.map(f => x(f) + ',' + y(f)).join(' ');
  const current = frames[selected];
  return '<svg viewBox="0 0 268 187" role="img" aria-label="Средняя половина квадрата ошибки по эпохам">' +
    '<path d="M49 18V152H251" fill="none" stroke="var(--faint)"/><text x="45" y="21" text-anchor="end">' + neuralNumber(max) + '</text><text x="36" y="154">0</text>' +
    '<polyline points="' + points + '" fill="none" stroke="var(--purple)" stroke-width="3"/><circle cx="' + x(current) + '" cy="' + y(current) + '" r="4.5" fill="var(--green)"/>' +
    '<text x="49" y="171">' + first + '</text>' + (last !== first ? '<text x="251" y="171" text-anchor="end">' + last + '</text>' : '') + '<text x="150" y="183" text-anchor="middle">эпоха</text></svg>';
}

async function neuralFile(name) {
  const response = await fetch('/neural-lab/' + name + '.py');
  if (!response.ok) throw Error('Не удалось загрузить пример Python. Обнови страницу.');
  return response.text();
}

async function mountNeuralLab(main, origin, tab) {
  const back = origin ? pathTo(origin, tab === "practice" ? "practice" : "theory") : "#ai-course/neural-networks";
  main.innerHTML = '<nav class="workspace-back"><a class="text-link" href="' + back + '">' +
    (origin ? 'Вернуться к уроку «' + esc(origin.title) + '»' : 'К курсу «Нейросети с нуля»') + '</a></nav>' +
    heading("Лаборатория нейросети", "Как научить лампу загораться, когда сработал ровно один из двух датчиков? Измени код модели, запусти Python и сравни её ответы до и после обучения.") +
    '<div class="nl-layout"><section class="nl-panel"><div class="nl-toolbar"><label class="nl-select">Модель <select id="nl-model" disabled><option value="network">Скрытый слой с ReLU</option><option value="linear">Один линейный нейрон</option></select></label>' +
    '<button class="btn primary" id="nl-run" disabled>' + icon("play") + 'Запустить обучение</button></div>' +
    codeEditorMarkup({file:"model.py", runtime:"Python · NumPy"}) +
    '<details class="hints"><summary>Что попробовать в коде</summary><p>Поставь rate = 0 и сравни первую и последнюю эпохи. Затем верни 0.1. Сравни обе модели на тех же четырёх входах XOR.</p><p>В train(X, y, record) входы имеют форму (4, 2), цели — (4, 1). Вызови record(epoch, predict), чтобы сохранить снимок. Функция predict принимает любую партию точек с двумя координатами и возвращает по числу на точку. Третий аргумент hidden необязателен: он показывает до шести активаций на объект.</p><p>Ctrl+Enter или ⌘+Enter запускает код. Черновик каждой модели сохраняется в этом браузере.</p></details>' +
    '<pre class="workspace-output" id="nl-log" aria-label="Вывод Python" hidden></pre></section>' +
    '<section class="nl-panel" aria-label="Визуализация обучения"><p id="nl-status" role="status">Подготавливаем Python…</p><div id="nl-results" hidden>' +
    '<div class="nl-timeline"><label for="nl-epoch">Эпоха <output id="nl-epoch-value"></output></label><input type="range" id="nl-epoch" min="0" step="1"><button class="btn secondary" id="nl-play" type="button">Воспроизвести</button></div>' +
    '<div class="nl-charts"><figure><h2>Карта решений</h2><div id="nl-map"></div><figcaption><i class="nl-key nl-zero"></i>Класс 0 <i class="nl-key nl-one"></i>Класс 1. Цифры в кружках — цели.</figcaption></figure>' +
    '<figure><h2>Ошибка обучения</h2><div id="nl-loss"></div><figcaption id="nl-stats"></figcaption></figure></div>' +
    '<label class="nl-select">Проследить вход <select id="nl-point">' + neuralInputs.map(([a,b], i) => '<option value="' + i + '">[' + a + ', ' + b + '] · цель ' + neuralTargets[i] + '</option>').join('') + '</select></label>' +
    '<p class="nl-trace" id="nl-trace"></p></div></section></div>';

  const panel = main.querySelector(".nl-layout");
  const get = selector => panel.querySelector(selector);
  const status = get("#nl-status"), results = get("#nl-results"), run = get("#nl-run");
  const model = get("#nl-model"), editor = get("#source"), log = get("#nl-log");
  const epoch = get("#nl-epoch"), point = get("#nl-point"), play = get("#nl-play");
  editor.disabled = true;
  let driver, templates;
  try {
    [driver, ...templates] = await Promise.all(["observe", "network", "linear"].map(neuralFile));
  } catch (error) {
    status.textContent = error.message;
    return;
  }
  if (!panel.isConnected) return;
  const drafts = workspaceStorage("neural-drafts") || {};
  const initial = model.value = workspaceStorage("neural-model") === "linear" ? "linear" : "network";
  const sourceFor = () => typeof drafts[model.value] === "string" ? drafts[model.value] : templates[model.selectedIndex];
  let frames = [], timer = null, busy = false, lastSource = null;

  function stop() {
    clearInterval(timer);
    timer = null;
    play.textContent = "Воспроизвести";
  }

  function draw() {
    const index = Number(epoch.value), i = Number(point.value);
    const f = frames[index];
    get("#nl-epoch-value").textContent = f.epoch;
    epoch.setAttribute("aria-valuetext", "Эпоха " + f.epoch);
    get("#nl-map").innerHTML = neuralBoundary(f, i);
    get("#nl-loss").innerHTML = neuralLoss(frames, index);
    const correct = f.scores.filter((v, j) => Number(v >= 0.5) === neuralTargets[j]).length;
    get("#nl-stats").textContent = '½ MSE = ' + neuralNumber(f.loss) + ' · Верно ' + correct + ' из 4 при пороге 0,5.';
    const hidden = f.hidden ? ' → Скрытые узлы [' + f.hidden[i].map(neuralNumber).join('; ') + ']' : '';
    get("#nl-trace").textContent = 'Вход [' + neuralInputs[i].join('; ') + ']' + hidden +
      ' → Выход ' + neuralNumber(f.scores[i]) + ' → Класс ' + Number(f.scores[i] >= 0.5);
  }

  epoch.oninput = () => { stop(); draw(); };
  point.onchange = draw;
  play.onclick = () => {
    if (timer !== null) { stop(); return; }
    if (Number(epoch.value) === frames.length - 1) epoch.value = 0;
    draw();
    play.textContent = "Пауза";
    timer = setInterval(() => {
      if (!panel.isConnected) { stop(); return; }
      epoch.value = Number(epoch.value) + 1;
      draw();
      if (Number(epoch.value) === frames.length - 1) stop();
    }, 220);
  };

  async function execute() {
    if (busy) return;
    busy = true;
    stop();
    run.disabled = model.disabled = true;
    log.hidden = results.hidden = true;
    lastSource = null;
    status.textContent = "Python обучает модель…";
    const source = editor.value;
    try {
      const response = await api("/api/ai/workspace", "POST", {mode:"terminal", script:"observe.py", cwd:"",
        files:{"model.py":source, "observe.py":driver}});
      if (!panel.isConnected) return;
      const marker = "\nNN_FRAMES=";
      const pos = response.stdout.lastIndexOf(marker);
      log.textContent = [(pos < 0 ? response.stdout : response.stdout.slice(0, pos)).trimEnd(), response.stderr.trimEnd()].filter(Boolean).join("\n");
      log.hidden = !log.textContent;
      if (!response.ok) throw Error(response.detail);
      if (pos < 0) throw Error("Python завершился без снимков обучения. Проверь вызовы record().");
      frames = parseNeuralFrames(response.stdout.slice(pos + marker.length));
      epoch.max = frames.length - 1;
      epoch.value = epoch.max;
      epoch.disabled = play.disabled = frames.length < 2;
      lastSource = source;
      draw();
      results.hidden = false;
      status.textContent = source === editor.value ? "Обучение завершено. Выбери эпоху для разбора." : "Код изменён. Показан предыдущий запуск.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
      run.disabled = model.disabled = false;
    }
  }

  const sync = bindSourceEditor(editor, sourceFor(), "python", value => {
    drafts[model.value] = value;
    const saved = workspaceStorage("neural-drafts", drafts);
    if (!saved) status.textContent = "Не удалось сохранить черновик в браузере.";
    else if (!busy && lastSource !== null) status.textContent = value === lastSource ? "Показан результат этого кода." : "Код изменён. Запусти обучение ещё раз.";
  }, execute);
  editor.maxLength = 48000 - driver.length;
  editor.disabled = false;
  run.onclick = execute;
  model.onchange = () => {
    stop();
    workspaceStorage("neural-model", model.value);
    editor.value = sourceFor();
    sync();
    results.hidden = log.hidden = true;
    lastSource = null;
    status.textContent = "Запусти выбранную модель, чтобы увидеть её обучение.";
  };
  run.disabled = model.disabled = false;
  if (typeof drafts[initial] === "string") status.textContent = "Черновик восстановлен. Запусти обучение, чтобы увидеть результат.";
  else await execute();
}
