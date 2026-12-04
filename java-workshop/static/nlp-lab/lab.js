"use strict";

function mountBpeExperiment(panel) {
  const rules = [["к", "о"], ["ко", "т"], ["и", "к"], ["кот", "ик"]];
  panel.innerHTML = '<label class="at-field">Слово <input type="text" value="котики" maxlength="40"></label>' +
    '<label class="at-field">Сколько правил применить <input type="range" min="0" max="4" value="0"></label>' +
    '<output class="math-live" aria-live="polite"></output>';
  function draw() {
    let pieces = Array.from(panel.querySelector('[type=text]').value.toLowerCase());
    const step = Number(panel.querySelector('[type=range]').value);
    for (const [left, right] of rules.slice(0, step)) {
      const next = [];
      for (let i = 0; i < pieces.length; i++) {
        if (pieces[i] === left && pieces[i + 1] === right) {
          next.push(left + right);
          i++;
        } else next.push(pieces[i]);
      }
      pieces = next;
    }
    const rule = step ? rules[step - 1].join(" + ") : "исходные символы";
    panel.querySelector("output").textContent = "Шаг " + step + " · " + rule + "\n" + (pieces.join(" │ ") || "Пустой ввод");
  }
  panel.addEventListener("input", draw);
  draw();
}

function readAttentionResult(output) {
  const data = JSON.parse(output);
  const n = data.tokens?.length, v = data.vocab?.length;
  const strings = list => Array.isArray(list) && list.every(x => typeof x === "string");
  const matrix = (rows, width) => Array.isArray(rows) && rows.length === n &&
    rows.every(row => Array.isArray(row) && row.length === width && row.every(Number.isFinite));
  if (!strings(data.tokens) || n < 1 || n > 12 || !strings(data.vocab) || v < 1 || v > 100 ||
      !Array.isArray(data.ids) || data.ids.length !== n || !data.ids.every(id => Number.isInteger(id) && id >= 0 && id < v) ||
      ![data.causal, data.full].every(mode => mode && matrix(mode.weights, n) && matrix(mode.logits, v) &&
        mode.weights.every(row => row.every(w => w >= 0 && w <= 1.00001) && Math.abs(row.reduce((a,b) => a+b,0)-1) < .0001))) {
    throw Error("Python вернул некорректные размеры или значения снимка.");
  }
  return data;
}

async function mountAttentionLab(main, origin, tab) {
  const back = origin ? pathTo(origin, tab === "practice" ? "practice" : "theory") : "#ai-course/nlp-transformers";
  main.innerHTML = '<nav class="workspace-back"><a class="text-link" href="' + back + '">' +
    (origin ? 'Вернуться к уроку «' + esc(origin.title) + '»' : 'К курсу «NLP и Transformers»') + '</a></nav>' +
    heading("Лаборатория внимания", "Введи фразу, выбери токен и посмотри, откуда он берёт контекст. Поменяй Python-код головы и сравни прогноз.") +
    '<div class="nl-layout at-lab"><section class="nl-panel"><label class="at-field">Фраза <input id="at-text" value="кот ест рыбу" maxlength="160" disabled></label>' +
    '<div class="lesson-actions"><button class="btn primary" id="at-run" disabled>' + icon("play") + 'Запустить Python</button></div>' +
    codeEditorMarkup({file:"attention.py",runtime:"Python · NumPy"}) +
    '<details class="hints"><summary>Как устроен эксперимент</summary><p>Четыре учебные фразы: «кот ест рыбу», «пёс ест корм», «кот пьёт молоко», «пёс пьёт воду». У всех есть цель конца фразы. Эмбеддинги заданы вручную, к ним прибавлен слабый синусоидальный позиционный сигнал. Новые слова и пунктуация получают ID 0.</p><p>Функция encode возвращает состояния токенов и матрицу внимания. Выходную голову лаборатория заново обучает на префиксах четырёх фраз при каждом запуске. Обе маски затем сравниваются с одной и той же обученной головой. Измени коэффициент 3.0 или матрицу значений v. Ctrl+Enter или ⌘+Enter запускает код.</p></details>' +
    '<pre class="workspace-output" id="at-log" aria-label="Вывод Python" hidden></pre></section>' +
    '<section class="nl-panel"><p role="status" id="at-status">Загружаем пример…</p><div id="at-results" hidden>' +
    '<div class="nl-toolbar"><label class="nl-select">Доступ к контексту <select id="at-mode"><option value="causal">До текущего токена</option><option value="full">В обе стороны</option></select></label></div>' +
    '<h2>Карта внимания</h2><p class="at-note">Выбери запрос слева. Столбцы показывают, с каким весом он читает каждую позицию.</p>' +
    '<div class="at-scroll" id="at-map"></div><p id="at-trace" class="nl-trace"></p>' +
    '<h2>Следующий токен</h2><label class="at-field">Температура <output id="at-tau"></output><input id="at-temp" type="range" min="0.25" max="2" step="0.25" value="1"></label>' +
    '<div id="at-probs" aria-live="polite"></div><p id="at-meaning" class="at-note"></p></div></section></div>';
  const panel = main.querySelector(".at-lab");
  const get = selector => panel.querySelector(selector);
  const editor = get("#source"), input = get("#at-text"), button = get("#at-run"), status = get("#at-status");
  const results = get("#at-results"), log = get("#at-log"), mode = get("#at-mode"), temp = get("#at-temp");
  editor.disabled = true;
  let starter, driver;
  try {
    [starter, driver] = await Promise.all(["attention", "experiment"].map(async name => {
      const res = await fetch("/nlp-lab/" + name + ".py");
      if (!res.ok) throw Error("Не удалось загрузить файлы лаборатории.");
      return res.text();
    }));
  } catch (e) { status.textContent = e.message; return; }
  if (!panel.isConnected) return;

  const draft = workspaceStorage("attention-v1");
  if (typeof draft?.text === "string") input.value = draft.text;
  let data = null, selected = 0, busy = false;
  function save() {
    if (!workspaceStorage("attention-v1", {code:editor.value,text:input.value}))
      status.textContent = "Не удалось сохранить черновик в браузере.";
    else if (!busy) status.textContent = data ? "Ввод изменён. Показан предыдущий запуск." : "Запусти код, чтобы построить карту.";
  }

  function probabilities() {
    const logits = data[mode.value].logits[selected], peak = Math.max(...logits);
    const tau = Number(temp.value);
    const masses = logits.map(z => Math.exp((z - peak) / tau));
    const total = masses.reduce((a,b) => a + b, 0);
    const ranked = masses.map((value, id) => ({id, p:value/total})).sort((a,b) => b.p-a.p);
    get("#at-tau").textContent = mathFmt(tau);
    get("#at-probs").innerHTML = ranked.slice(0, 3).map(({id,p}) =>
      '<div class="at-rank"><span>' + esc(data.vocab[id]) + '</span><progress max="1" value="' + p + '"></progress><span>' + mathFmt(p*100) + '%</span></div>').join("");
  }

  function draw() {
    const weights = data[mode.value].weights;
    const title = (word,i) => esc(word) + ' · ' + i;
    get("#at-map").innerHTML = '<table><caption class="sr-only">Веса внимания по запросам и ключам</caption><thead><tr><th scope="col">Запрос ↓</th>' +
      data.tokens.map((word,i) => '<th scope="col">' + title(word,i) + '</th>').join('') + '</tr></thead><tbody>' +
      weights.map((row,i) => '<tr' + (i === selected ? ' class="at-active"' : '') + '><th scope="row"><button type="button" data-query="' + i + '" aria-pressed="' + (i===selected) + '">' +
        title(data.tokens[i],i) + '</button></th>' + row.map(w => '<td style="--weight:' + Math.min(45,w*45) + '%">' +
        (w === 0 ? '0' : w < .001 ? '<small>&lt;0,001</small>' : mathFmt(w)) + '</td>').join('') + '</tr>').join('') + '</tbody></table>';
    const weightsHere = weights[selected];
    const top = weightsHere.indexOf(Math.max(...weightsHere));
    const id = data.ids[selected];
    get("#at-trace").textContent = 'Запрос «' + data.tokens[selected] + '» · ID ' + id + ' (' + data.vocab[id] +
      '). Наибольший вес ' + mathFmt(weightsHere[top]) + ' у «' + data.tokens[top] + '» на позиции ' + top + '.';
    const readsFuture = weightsHere.slice(selected+1).some(w => w > 0);
    get("#at-meaning").textContent = readsFuture ? 'Эта строка видит продолжение. Сравни прогноз с причинной маской на той же позиции.' :
      'Три наиболее вероятных продолжения после позиции ' + selected + ' на учебном словаре. Вероятности рассчитаны по всем его токенам.';
    probabilities();
  }

  get("#at-map").onclick = event => {
    const target = event.target.closest("button[data-query]");
    if (!target || !data) return;
    selected = Number(target.dataset.query);
    draw();
    get('#at-map button[data-query="' + selected + '"]').focus({preventScroll:true});
  };
  mode.onchange = draw;
  temp.oninput = probabilities;

  async function run() {
    if (busy) return;
    const text = input.value.trim(), code = editor.value;
    if (!text) { status.textContent = "Введи фразу для опыта."; results.hidden = true; return; }
    busy = true;
    button.disabled = true;
    results.hidden = log.hidden = true;
    status.textContent = "Python вычисляет внимание и обучает выходную голову…";
    try {
      const result = await api("/api/ai/workspace","POST",{mode:"terminal",script:"experiment.py",cwd:"",stdin:text,
        files:{"attention.py":code,"experiment.py":driver}});
      if (!panel.isConnected) return;
      const marker = "\nATTENTION_RESULT=", pos = result.stdout.lastIndexOf(marker);
      log.textContent = [(pos < 0 ? result.stdout : result.stdout.slice(0,pos)).trimEnd(), result.stderr.trimEnd()].filter(Boolean).join("\n");
      log.hidden = !log.textContent;
      if (!result.ok) throw Error(result.detail);
      if (pos < 0) throw Error("Python завершился без снимка внимания.");
      const fresh = readAttentionResult(result.stdout.slice(pos+marker.length));
      selected = Math.min(data ? selected : 1, fresh.tokens.length-1);
      data = fresh;
      draw();
      results.hidden = false;
      status.textContent = code === editor.value && text === input.value.trim() ? "Готово. Исследуй позиции и переключай маску." : "Ввод изменён. Показан предыдущий запуск.";
    } catch (e) { status.textContent = e.message; }
    finally { busy = false; button.disabled = false; }
  }
  editor.maxLength = 48000 - driver.length;
  bindSourceEditor(editor, typeof draft?.code === "string" ? draft.code : starter, "python", save, run);
  input.oninput = save;
  input.onkeydown = e => { if (e.key === "Enter") run(); };
  button.onclick = run;
  editor.disabled = input.disabled = button.disabled = false;
  if (typeof draft?.code === "string") status.textContent = "Черновик восстановлен. Запусти Python для нового расчёта.";
  else await run();
}
