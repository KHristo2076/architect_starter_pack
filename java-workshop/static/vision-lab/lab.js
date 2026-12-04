"use strict";

function mountVisionFilter(panel) {
  const pixels = Array.from({length:5}, () => [0,0,1,1,1]);
  const filters = {
    edge: [[-1,0,1],[-1,0,1],[-1,0,1]],
    horizontal: [[-1,-1,-1],[0,0,0],[1,1,1]],
    average: Array.from({length:3}, () => [1/9,1/9,1/9]),
  };
  panel.classList.add("cv-filter");
  panel.innerHTML = '<label>Ядро <select><option value="edge">Вертикальная граница</option><option value="horizontal">Горизонтальная граница</option><option value="average">Средняя яркость</option></select></label>' +
    '<label>Столбец начала окна <input type="range" min="0" max="2" step="1" value="0"><output></output></label>' +
    '<div class="cv-pixels" aria-label="Изображение 5 на 5"></div><pre class="cv-kernel"></pre><output class="math-live" aria-live="polite"></output>';
  function draw() {
    const start = Number(panel.querySelector("input").value);
    const kernel = filters[panel.querySelector("select").value];
    let sum = 0;
    panel.querySelector(".cv-pixels").innerHTML = pixels.flatMap((row, y) => row.map((p,x) => {
      const inside = y>=1 && y<=3 && x>=start && x<start+3;
      if (inside) sum += p*kernel[y-1][x-start];
      return '<span class="' + (inside ? "cv-window" : "") + '" style="background:' + (p ? "#e8defe;color:#20182c" : "#29243b;color:#fff") + '">' + p + '</span>';
    })).join("");
    panel.querySelector(".cv-kernel").textContent = kernel.map(row=>row.map(v=>v===1/9 ? "1/9" : String(v).padStart(2)).join("  ")).join("\n");
    panel.querySelector("label output").textContent = start;
    panel.querySelector(".math-live").textContent = "Значение карты признаков в позиции [1, " + start + "] = " + mathFmt(sum) + ".";
  }
  panel.addEventListener("input",draw);
  draw();
}

async function mountVisionLab(main, origin, tab) {
  const back = origin ? pathTo(origin,tab==="practice" ? "practice" : "theory") : "#ai-course/vision-generative";
  main.innerHTML = '<nav class="workspace-back"><a class="text-link" href="'+back+'">'+(origin ? 'Вернуться к уроку «'+esc(origin.title)+'»' : 'К курсу «Компьютерное зрение и генеративные модели»')+'</a></nav>'+
    heading("Лаборатория диффузии","Как кольцо возникает из случайных пикселей? Измени Python-код восстановления и просмотри двенадцать обратных шагов.")+
    '<div class="nl-layout cv-lab"><section class="nl-panel"><h2>Эксперимент</h2><div class="cv-settings">' +
    '<label>Старт<select id="cv-mode"><option value="generate">Чистый шум</option><option value="restore">Зашумлённая фигура</option></select></label>'+
    '<label>Форма<select id="cv-shape"><option value="all">Любая</option><option value="ring">Кольцо</option><option value="cross">Крест</option><option value="diamond">Ромб</option></select></label>'+
    '<label>Seed шума<input id="cv-seed" type="number" min="0" max="99999" step="1" value="23"></label></div>'+
    '<div class="lesson-actions"><button class="btn primary" id="cv-run" disabled>'+icon("play")+'Запустить Python</button></div>'+
    codeEditorMarkup({file:"denoiser.py",runtime:"Python · NumPy"})+
    '<details class="hints"><summary>Как поставить контрольный опыт</summary><p>Оставь тот же seed и выбери сначала кольцо, затем крест. Начальный шум при генерации совпадёт. Условие меняет набор допустимых фигур. Теперь замени строку с scores на scores = np.zeros(len(patterns)). Сравни контуры на последнем шаге.</p>'+
    '<p>У модели двенадцать прототипов — три фигуры в четырёх положениях. Каждый прототип оценён по 16 синтетическим примерам. Python вычисляет вероятности прототипов при гауссовом шуме и смешивает их. В больших диффузионных моделях оценку чистого сигнала или шума обычно учит нейросеть. Здесь все веса смеси можно вычислить явно.</p>'+
    '<a class="text-link" href="/vision-lab/experiment.py" target="_blank" rel="noopener">Код подготовки данных и семплера</a></details>'+
    '<pre class="workspace-output" id="cv-log" aria-label="Вывод Python" hidden></pre></section>'+
    '<section class="nl-panel"><h2>Обратный процесс</h2><p id="cv-status" role="status">Загружаем эксперимент…</p><div id="cv-results" hidden>'+
    '<label class="cv-time"><span>Шаг <output id="cv-count"></output></span><input type="range" min="0" max="12" step="1" value="6" aria-label="Обратный шаг"></label>'+
    '<div class="cv-images">'+[["state","Состояние на шаге"],["estimate","Оценка чистого кадра"],["source","Исходная фигура"]].map(([id,label])=>'<figure id="cv-'+id+'"><canvas width="12" height="12" role="img" aria-label="'+label+'"></canvas><figcaption>'+label+'</figcaption></figure>').join("")+'</div>'+
    '<p class="nl-trace" id="cv-trace"></p></div></section></div>';
  const panel=main.querySelector(".cv-lab"), get=sel=>panel.querySelector(sel);
  const editor=get("#source"), button=get("#cv-run"), mode=get("#cv-mode"), shape=get("#cv-shape"), seed=get("#cv-seed");
  const results=get("#cv-results"), status=get("#cv-status"), log=get("#cv-log"), timeline=get(".cv-time input");
  editor.disabled=true;
  let code, driver;
  try {
    [code,driver]=await Promise.all(["denoiser","experiment"].map(async f=>{
      const r=await fetch("/vision-lab/"+f+".py");
      if (!r.ok) throw Error("Не удалось загрузить Python-код опыта.");
      return r.text();
    }));
  } catch(error) {status.textContent=error.message;return;}
  if (!panel.isConnected) return;
  const draft=workspaceStorage("vision-ddim-v1");
  if (Array.from(mode.options).some(o=>o.value===draft?.mode)) mode.value=draft.mode;
  if (Array.from(shape.options).some(o=>o.value===draft?.shape)) shape.value=draft.shape;
  if (typeof draft?.seed==="string") seed.value=draft.seed;
  let data, busy=false;
  const settings=()=>({mode:mode.value,shape:shape.value,seed:seed.value,code:editor.value});
  function save(){
    if (!workspaceStorage("vision-ddim-v1",settings())) status.textContent="Черновик не удалось сохранить в браузере.";
    else if (!busy) status.textContent=results.hidden ? "Запусти опыт с новыми настройками." : "Настройки изменились. На экране предыдущий запуск.";
  }
  function paint(which,hex){
    const canvas=get("#cv-"+which+" canvas"), ctx=canvas.getContext("2d"), image=ctx.createImageData(12,12);
    for(let i=0;i<144;i++){
      const v=parseInt(hex.slice(i*2,i*2+2),16)/255;
      image.data.set([24+208*v,19+207*v,39+209*v,255],i*4);
    }
    ctx.putImageData(image,0,0);
  }
  function draw(){
    const i=Number(timeline.value);
    get("#cv-count").textContent=i+" / 12";
    paint("state",data.states[i]);
    get("#cv-estimate").hidden=i===12;
    if(i<12) paint("estimate",data.estimates[i]);
    get("#cv-source").hidden=!data.source;
    if(data.source) paint("source",data.source);
    get("#cv-trace").textContent="Доля сигнала по расписанию "+mathFmt(data.alpha[i]*100)+"%. "+
      (i===12 ? "Обратные шаги завершены." : "Слева текущее состояние, рядом прогноз того, каким мог быть чистый кадр.")+
      (data.source ? " MSE итогового восстановления "+mathFmt(data.mse)+" на шкале яркости от −1 до 1." : "");
  }
  async function run(){
    if (busy) return;
    if (!seed.value || !seed.validity.valid){status.textContent="Введи целый seed от 0 до 99999.";return;}
    const snapshot=settings();
    busy=button.disabled=true;
    results.hidden=log.hidden=true;
    status.textContent="Python оценивает прототипы и вычисляет кадры…";
    try {
      const response=await api("/api/ai/workspace","POST",{mode:"terminal",script:"experiment.py",cwd:"",
        stdin:JSON.stringify({seed:Number(snapshot.seed),mode:snapshot.mode,shape:snapshot.shape}),
        files:{"denoiser.py":snapshot.code,"experiment.py":driver}});
      if(!panel.isConnected) return;
      const marker="\nVISION_RESULT=", pos=response.stdout.lastIndexOf(marker);
      log.textContent=[(pos<0 ? response.stdout : response.stdout.slice(0,pos)).trimEnd(),response.stderr.trimEnd()].filter(Boolean).join("\n");
      log.hidden=!log.textContent;
      if (!response.ok) throw Error(response.detail);
      if (pos<0) throw Error("В выводе Python отсутствуют кадры опыта.");
      const next=JSON.parse(response.stdout.slice(pos+marker.length));
      const pixels=x=>typeof x==="string" && /^[a-f0-9]{288}$/.test(x);
      const series=(arr,n,valid)=>Array.isArray(arr) && arr.length===n && arr.every(valid);
      if (!series(next.states,13,pixels) || !series(next.estimates,12,pixels) || !series(next.alpha,13,Number.isFinite) ||
          (snapshot.mode==="restore" && (!pixels(next.source) || !Number.isFinite(next.mse)))) throw Error("Проверь размеры и значения кадров.");
      data=next;
      draw();
      results.hidden=false;
      status.textContent=JSON.stringify(settings())===JSON.stringify(snapshot) ? "Кадры готовы. Передвигай ползунок, чтобы увидеть ход генерации." : "Показаны кадры с настройками на момент запуска.";
    } catch(error){status.textContent=error.message;}
    finally{busy=false;button.disabled=false;}
  }
  timeline.oninput=draw;
  editor.maxLength=48000-driver.length;
  bindSourceEditor(editor,typeof draft?.code==="string" ? draft.code : code,"python",save,run);
  mode.onchange=shape.onchange=seed.oninput=save;
  button.onclick=run;
  editor.disabled=button.disabled=false;
  if(typeof draft?.code==="string") status.textContent="Черновик восстановлен. Запусти Python для нового опыта.";
  else await run();
}

function mountVisionVolume(panel) {
  panel.innerHTML='<figure class="cv-volume"><canvas width="101" height="101" role="img" aria-label="Два полупрозрачных шара при выбранном ракурсе"></canvas><figcaption>Ортографическая камера смотрит в центр сцены. Красный и синий шары занимают постоянные места. Поворот на 180° меняет их порядок на центральном луче.</figcaption></figure>'+
    '<div class="math-sliders"><label>Поворот камеры <output></output><input aria-label="Поворот камеры" type="range" min="0" max="180" step="5" value="0"></label>'+
    '<label>Плотность красного шара <output></output><input aria-label="Плотность красного шара" type="range" min="0" max="5" step=".1" value="1.2"></label></div>'+
    '<output class="math-live" aria-live="polite"></output>';
  const inputs=panel.querySelectorAll("input"), labels=panel.querySelectorAll("label output");
  const ctx=panel.querySelector("canvas").getContext("2d");
  const frame=ctx.createImageData(101,101);
  function draw(){
    const degrees=Number(inputs[0].value), angle=degrees*Math.PI/180, density=Number(inputs[1].value);
    labels[0].textContent=degrees+"°";
    labels[1].textContent=mathFmt(density);
    const spheres=[{x:-.15,z:.83,r:.72,d:density,color:[.94,.29,.28],name:"красный"},{x:.15,z:-.83,r:.82,d:1.6,color:[.21,.53,.99],name:"синий"}];
    for(const ball of spheres){
      ball.screenX=ball.x*Math.cos(angle)-ball.z*Math.sin(angle);
      ball.depth=ball.x*Math.sin(angle)+ball.z*Math.cos(angle);
    }
    spheres.sort((a,b)=>b.depth-a.depth);
    for(let y=0;y<101;y++){
      for(let x=0;x<101;x++){
        const sx=(x-50)/30, sy=(50-y)/30;
        let transmission=1;
        const color=[0,0,0], center=x===50 && y===50, contributions=[];
        for(const ball of spheres){
          const height=ball.r**2-(sx-ball.screenX)**2-sy**2;
          if(height<=0) continue;
          const alpha=1-Math.exp(-ball.d*2*Math.sqrt(height));
          const weight=transmission*alpha;
          for(let c=0;c<3;c++) color[c]+=weight*ball.color[c];
          transmission*=1-alpha;
          if(center) contributions.push(ball.name+" "+mathFmt(weight*100)+"%");
        }
        const bg=[.10,.09,.15], offset=(y*101+x)*4;
        for(let c=0;c<3;c++) frame.data[offset+c]=(color[c]+transmission*bg[c])*255;
        frame.data[offset+3]=255;
        if(center) panel.querySelector(".math-live").textContent="Вклад в центральный пиксель — "+[...contributions,"фон "+mathFmt(transmission*100)+"%"].join(", ")+".";
      }
    }
    ctx.putImageData(frame,0,0);
  }
  panel.addEventListener("input",draw);
  draw();
}
