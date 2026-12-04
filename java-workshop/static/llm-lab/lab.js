"use strict";

async function mountLlmLab(main, origin, tab) {
  const back = origin ? pathTo(origin, tab === "practice" ? "practice" : "theory") : "#ai-course/llm-training";
  main.innerHTML = '<nav class="workspace-back"><a class="text-link" href="' + back + '">' +
    (origin ? 'Вернуться к уроку «' + esc(origin.title) + '»' : 'К курсу «LLM: обучение и адаптация»') + '</a></nav>' +
    heading("Лаборатория адаптации", "Обучи маленький Transformer на журнале заказов и рейсов. Проверь, как демонстрации и выбор оператора меняют следующее слово.") +
    '<div class="nl-layout llm-lab"><section class="nl-panel"><h2>Рецепт обучения</h2>' +
    '<p>Начни с DPO_STEPS = 0. Какими станут два последних столбца?</p>' +
    '<div class="lesson-actions"><button class="btn primary" id="llm-run" disabled>' + icon("play") + 'Обучить модель</button></div>' +
    codeEditorMarkup({file:"recipe.py",runtime:"Python · NumPy"}) +
    '<details class="hints"><summary>На каких данных учится модель?</summary><p>Словарь состоит из девяти токенов. Для каждой из шести фраз в журнале пять общих ответов «принят» и один предметный — «собран» для заказа или «вылетел» для рейса. Предобучение учитывает все три позиции цели.</p>' +
    '<p>Для «узнай» и «проверь» показываем по две предметные демонстрации и одну общую. По умолчанию SFT оценивает только последнее слово. В DPO оператор выбирает предметный ответ из пары с «принят». Reference фиксируется сразу после SFT. У глагола «сверь» есть только записи журнала.</p>' +
    '<p>Одна причинная голова внимания, позиционные эмбеддинги, две остаточные связи, полносвязный слой с tanh и выходная матрица обучаются в контейнере. При каждом запуске восстанавливается одинаковая инициализация, в начале каждого этапа сбрасывается состояние Adam. Код модели и обратного прохода можно открыть отдельно.</p>' +
    '<a class="text-link" href="/llm-lab/experiment.py" target="_blank" rel="noopener">Исходный код модели и эксперимента</a></details>' +
    '<pre id="llm-log" class="workspace-output" hidden aria-label="Вывод Python"></pre></section>' +
    '<section class="nl-panel"><h2>Вероятность следующего слова</h2><p id="llm-status" role="status">Загружаем Python…</p>' +
    '<div id="llm-results" hidden><label class="nl-select">Запрос <select id="llm-prompt"></select></label><p id="llm-split"></p>' +
    '<figure><div class="llm-chart"></div><figcaption id="llm-legend"></figcaption></figure>' +
    '<p class="nl-trace" id="llm-trace"></p><details class="hints"><summary>Вероятности всех слов</summary><div class="llm-table"></div></details></div></section></div>';
  const panel = main.querySelector(".llm-lab");
  const get = selector => panel.querySelector(selector);
  const editor = get("#source"), runButton = get("#llm-run"), status = get("#llm-status");
  const resultPanel = get("#llm-results"), log = get("#llm-log"), prompt = get("#llm-prompt");
  editor.disabled = true;
  let starter, driver;
  try {
    [starter, driver] = await Promise.all(["recipe", "experiment"].map(async file => {
      const res = await fetch("/llm-lab/" + file + ".py");
      if (!res.ok) throw Error("Не удалось загрузить файлы эксперимента.");
      return res.text();
    }));
  } catch (error) { status.textContent = error.message; return; }
  if (!panel.isConnected) return;
  const draft = workspaceStorage("llm-recipe-v1"), stages = ["Старт", "Предобучение", "SFT", "DPO"];
  let data, busy = false;
  function save() {
    if (!workspaceStorage("llm-recipe-v1", {code:editor.value})) status.textContent = "Черновик не удалось сохранить в браузере.";
    else if (!busy) status.textContent = resultPanel.hidden ? "Запусти изменённый рецепт." : "Рецепт изменён. График относится к предыдущему запуску.";
  }

  function draw() {
    const i = prompt.selectedIndex, chosen = data.chosen[i], rejected = data.rejected;
    const name = esc(data.vocab[chosen]), other = esc(data.vocab[rejected]);
    const pct = n => mathFmt(n * 100) + "%";
    const rows = data.stages.map(stage => stage[i]);
    get("#llm-split").textContent = i < 4 ? "Этот запрос входил и в журнал, и в наборы адаптации." : "Этот запрос был в журнале. На этапах SFT и DPO примеров с «сверь» не было.";
    get(".llm-chart").innerHTML = rows.map((row, s) => {
      const values = [row[chosen], row[rejected], Math.max(0, 1-row[chosen]-row[rejected])];
      const segments = values.map((v, k) => '<i class="llm-tone-' + k + '" style="height:' + (100*v) + '%"></i>').join("");
      return '<div><strong>' + pct(row[chosen]) + '</strong><div class="llm-stack" aria-hidden="true">' + segments + '</div><span>' + stages[s] + '</span></div>';
    }).join("");
    get("#llm-legend").innerHTML = ['«' + name + '»', '«' + other + '»', 'Остальной словарь'].map((word,k) => '<span><i class="llm-tone-' + k + '"></i>' + word + '</span>').join("");
    const change = 100*(rows[3][chosen]-rows[2][chosen]);
    get("#llm-trace").textContent = 'После SFT шанс «' + data.vocab[chosen] + '» составлял ' + pct(rows[2][chosen]) +
      ', после DPO — ' + pct(rows[3][chosen]) + '. Изменение ' + (change > 0 ? '+' : '') + mathFmt(change) + ' п. п.';
    get(".llm-table").innerHTML = '<table><thead><tr><th scope="col">Токен</th>' + stages.map(s => '<th scope="col">'+s+'</th>').join('') +
      '</tr></thead><tbody>' + data.vocab.map((word,k) => '<tr><th scope="row">'+esc(word)+'</th>'+rows.map(row=>'<td>'+pct(row[k])+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  }

  async function run() {
    if (busy) return;
    busy = runButton.disabled = true;
    resultPanel.hidden = log.hidden = true;
    status.textContent = "Python обучает модель и сохраняет четыре снимка…";
    const code = editor.value;
    try {
      const response = await api("/api/ai/workspace","POST",{mode:"terminal",script:"experiment.py",cwd:"",stdin:"",
        files:{"experiment.py":driver,"recipe.py":code}});
      if (!panel.isConnected) return;
      const marker = "\nLLM_RESULT=", pos = response.stdout.lastIndexOf(marker);
      log.textContent = [(pos < 0 ? response.stdout : response.stdout.slice(0,pos)).trimEnd(),response.stderr.trimEnd()].filter(Boolean).join("\n");
      log.hidden = !log.textContent;
      if (!response.ok) throw Error(response.detail);
      if (pos < 0) throw Error("Python завершился без снимков модели.");
      const next = JSON.parse(response.stdout.slice(pos+marker.length));
      const labels = (v,n) => Array.isArray(v) && v.length === n && v.every(t=>typeof t==="string");
      const id = k => Number.isInteger(k) && k>=0 && k<9;
      if (!labels(next.prompts,6) || !labels(next.vocab,9) || !id(next.rejected) || !Array.isArray(next.chosen) ||
          next.chosen.length!==6 || !next.chosen.every(id) || !Array.isArray(next.stages) || next.stages.length!==4 ||
          !next.stages.every(stage=>Array.isArray(stage) && stage.length===6 && stage.every(row=>
            Array.isArray(row) && row.length===9 && row.every(p=>Number.isFinite(p) && p>=0 && p<=1) && Math.abs(row.reduce((a,b)=>a+b,0)-1)<1e-5)))
        throw Error("Модель вернула некорректные распределения.");
      const selected = Math.max(0,prompt.selectedIndex);
      data = next;
      prompt.replaceChildren(...data.prompts.map(p=>new Option(p)));
      prompt.selectedIndex = selected;
      draw();
      resultPanel.hidden = false;
      status.textContent = code === editor.value ? "Обучение завершено. Сравни четыре снимка на одном запросе." : "График относится к рецепту на момент запуска.";
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; runButton.disabled = false; }
  }
  prompt.onchange = draw;
  editor.maxLength = 48000 - driver.length;
  bindSourceEditor(editor, typeof draft?.code === "string" ? draft.code : starter, "python", save, run);
  runButton.onclick = run;
  editor.disabled = runButton.disabled = false;
  if (typeof draft?.code === "string") status.textContent = "Черновик восстановлен. Запусти обучение для нового расчёта.";
  else await run();
}
