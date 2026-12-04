"use strict";

function mmWav(pcm, rate) {
  const bytes = new Uint8Array(44 + pcm.length);
  const view = new DataView(bytes.buffer);
  const tag = (pos,s) => bytes.set(Array.from(s, c=>c.charCodeAt(0)),pos);
  tag(0,"RIFF"); view.setUint32(4,36+pcm.length,true); tag(8,"WAVE");
  tag(12,"fmt "); view.setUint32(16,16,true); view.setUint16(20,1,true); view.setUint16(22,1,true);
  view.setUint32(24,rate,true); view.setUint32(28,rate,true); view.setUint16(32,1,true); view.setUint16(34,8,true);
  tag(36,"data"); view.setUint32(40,pcm.length,true); bytes.set(pcm,44);
  return "data:audio/wav;base64,"+btoa(String.fromCharCode(...bytes));
}

function mountMmVoice(panel) {
  panel.innerHTML='<div class="math-sliders"><label>Основная частота F0 <output></output><input type="range" min="90" max="240" step="5" value="120" aria-label="Основная частота"></label>'+
    '<label>Первая форманта F1 <output></output><input type="range" min="300" max="850" step="10" value="720" aria-label="Первая форманта"></label></div>'+
    '<figure><canvas class="mm-harmonics" width="500" height="116" role="img" aria-label="Относительные амплитуды гармоник от 0 до 4000 Гц"></canvas>'+
    '<figcaption>Слева направо частота растёт до 4000 Гц. Высота линии показывает амплитуду гармоники. Вторая форманта фиксирована на 1250 Гц.</figcaption></figure>'+
    '<audio aria-label="Синтезированная гласная" controls preload="auto"></audio><output class="math-live" aria-live="polite"></output>';
  const inputs=panel.querySelectorAll("input"), labels=panel.querySelectorAll("label output");
  const canvas=panel.querySelector("canvas"), ctx=canvas.getContext("2d");
  function synth(){
    const f0=Number(inputs[0].value), f1=Number(inputs[1].value);
    labels[0].textContent=f0+" Гц"; labels[1].textContent=f1+" Гц";
    const rate=8000, wave=new Float64Array(4800), freqs=[];
    const peak=(f,c,b)=>Math.exp(-.5*((f-c)/b)**2);
    for(let h=1;h*f0<rate/2;h++){
      const f=h*f0, amp=(.035+peak(f,f1,90)+.8*peak(f,1250,120))/Math.sqrt(h);
      freqs.push({f,amp});
      for(let n=0;n<wave.length;n++) wave[n]+=amp*Math.sin(2*Math.PI*f*n/rate);
    }
    const scale=Math.max(...wave.map(Math.abs));
    const pcm=Uint8Array.from(wave,(v,i)=>Math.round(128+95*v/scale*Math.min(1,i/160,(wave.length-1-i)/160)));
    panel.querySelector("audio").src=mmWav(pcm,rate);
    ctx.fillStyle="#211b31";ctx.fillRect(0,0,500,116);
    const maximum=Math.max(...freqs.map(v=>v.amp));
    ctx.fillStyle="#c4a6ff";
    for(const {f,amp} of freqs) ctx.fillRect(f/4000*498,114-108*amp/maximum,3,108*amp/maximum);
    panel.querySelector(".math-live").textContent="Расстояние между гармониками "+f0+" Гц. Период "+mathFmt(1000/f0)+" мс. Послушай, как изменился звук.";
  }
  panel.addEventListener("input",synth);synth();
}

function mountMmCtc(panel) {
  const path=["к","к","·","о","о","·","т"], options=["·","к","о","т"];
  panel.innerHTML='<p>Выбирай метку каждого кадра. Точка обозначает blank. Попробуй получить «коот» из семи кадров.</p><div class="mm-ctc"></div><output class="math-live" aria-live="polite"></output>';
  const grid=panel.querySelector(".mm-ctc");
  path.forEach((v,i)=>{
    const label=document.createElement("label");label.textContent="Кадр "+(i+1);
    const select=document.createElement("select");
    for(const token of options) select.add(new Option(token,token));
    select.value=v; label.append(select);grid.append(label);
  });
  function draw(){
    const current=Array.from(grid.querySelectorAll("select"),s=>s.value);
    const collapsed=current.filter((v,i)=>i===0||v!==current[i-1]);
    panel.querySelector("output").textContent="После слияния повторов: "+collapsed.join(" ")+"\nПосле удаления blank: "+(collapsed.filter(v=>v!=="·").join("")||"пустая строка");
  }
  grid.addEventListener("change",draw);draw();
}

async function mountMultimodalLab(main, origin, tab) {
  const back=origin ? pathTo(origin,tab==="practice"?"practice":"theory") : "#ai-course/multimodal-audio";
  main.innerHTML='<nav class="workspace-back"><a class="text-link" href="'+back+'">'+(origin?'Вернуться к уроку «'+esc(origin.title)+'»':'К курсу «Мультимодальные и голосовые системы»')+'</a></nav>'+
    heading("Поиск по звуку и тексту","Пульт сообщает состояние двумя способами — коротким сигналом и подписью. Найди нужную пиктограмму, даже когда эти подсказки противоречат друг другу.")+
    '<div class="nl-layout mm-lab"><section class="nl-panel"><h2>Запрос</h2><div class="mm-settings">'+
    '<label>Сигнал <select id="mm-kind"><option value="0">Два тона вверх</option><option value="1">Два одинаковых тона</option><option value="2">Два тона вниз</option></select></label>'+
    '<label>Seed шума <input type="number" id="mm-seed" min="0" max="9999" step="1" value="17"></label>'+
    '<label class="mm-wide">Текст <input id="mm-text" type="text" value="заказ готов" maxlength="120"></label></div>'+
    '<div class="math-sliders"><label>Шум <output></output><input id="mm-noise" type="range" min="0" max="1" step=".05" value=".1"></label>'+
    '<label>Доля текста <output></output><input id="mm-weight" type="range" min="0" max="1" step=".05" value=".5"></label></div>'+
    '<div class="lesson-actions"><button class="btn primary" id="mm-run" disabled>'+icon("play")+'Запустить Python</button></div>'+
    codeEditorMarkup({file:"encoder.py",runtime:"Python · NumPy"})+
    '<details class="hints"><summary>Какие пары видела модель?</summary><p>Галерея содержит галочку, знак паузы и крест. Для каждой пиктограммы есть 30 обучающих троек. Положение штрихов, частота тонов и шум слегка меняются. Две линейные проекции учатся предсказывать центрированные пиксели по звуковым признакам и частотам слов.</p>'+
    '<p>Подписи для галочки — «заказ готов», «работа завершена», «всё готово». Для паузы — «идёт ожидание», «ждём ответ», «подожди немного». Для креста — «произошла ошибка», «работа прервана», «сбой системы». Неизвестное слово даёт нулевой вклад.</p>'+
    '<p>Попробуй сигнал вверх и подпись «сбой системы». Запусти сначала с долей текста 0, затем 1. После этого замени число 4 в np.array_split(energy, 4, axis=0) на 1: усреднение скроет порядок тонов.</p>'+
    '<a class="text-link" href="/multimodal-lab/experiment.py" target="_blank" rel="noopener">Код генерации сигналов и обучения проекций</a></details>'+
    '<pre id="mm-log" class="workspace-output" aria-label="Вывод Python" hidden></pre></section>'+
    '<section class="nl-panel"><h2>Что услышала модель</h2><p role="status" id="mm-status">Загружаем код…</p><div id="mm-results" hidden>'+
    '<audio controls preload="auto" aria-label="Сигнал запроса"></audio><figure><canvas class="mm-spec" role="img" aria-label="Спектрограмма звукового запроса"></canvas>'+
    '<figcaption>Время идёт слева направо. Частота растёт снизу вверх от 0 до 4000 Гц. Светлые ячейки содержат больше энергии.</figcaption></figure>'+
    '<h2>Совпадения с изображениями</h2><div class="mm-gallery"></div><p class="nl-trace"></p></div></section></div>';
  const panel=main.querySelector(".mm-lab"), get=s=>panel.querySelector(s);
  const editor=get("#source"), button=get("#mm-run"), status=get("#mm-status"), results=get("#mm-results"), log=get("#mm-log");
  const fields=Object.fromEntries(["kind","seed","text","noise","weight"].map(k=>[k,get("#mm-"+k)]));
  const draft=workspaceStorage("mm-search-v1");
  for(const [k,field] of Object.entries(fields)) if(typeof draft?.[k]==="string") field.value=draft[k];
  const settings=()=>Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value]));
  function labels(){for(const k of ["weight","noise"]) fields[k].previousElementSibling.textContent=mathFmt(Number(fields[k].value));}
  labels();
  editor.disabled=true;
  let starter,driver,busy=false;
  try {
    [starter,driver]=await Promise.all(["encoder","experiment"].map(async file=>{
      const r=await fetch("/multimodal-lab/"+file+".py");
      if(!r.ok) throw Error("Не удалось загрузить Python-код.");
      return r.text();
    }));
  } catch(error){status.textContent=error.message;return;}
  if(!panel.isConnected) return;
  function save(){
    labels();
    if (!workspaceStorage("mm-search-v1",{...settings(),code:editor.value})) status.textContent="Черновик не удалось сохранить в браузере.";
    else if(!busy) status.textContent=results.hidden?"Запусти опыт с новыми настройками.":"Настройки изменены. Показан предыдущий запуск.";
  }
  function draw(data){
    const unpack=(s,n)=>{if(typeof s!=="string" || s.length>12000) throw Error("Некорректные данные сигнала.");
      const bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));if(bytes.length!==n) throw Error("Неверный размер сигнала.");return bytes;};
    const triple=(v,fn)=>Array.isArray(v)&&v.length===3&&v.every(fn);
    if(data.frames!==50 || data.rate!==8000 || !triple(data.names,v=>typeof v==="string") ||
       ![data.audio,data.text,data.scores].every(v=>triple(v,Number.isFinite)) || !triple(data.icons,v=>typeof v==="string") ||
       !Number.isInteger(data.words) || typeof data.active!=="boolean") throw Error("Проверь размеры признаков и выход Python.");
    const samples=unpack(data.pcm,4096), spec=unpack(data.spec,data.frames*65);
    get("audio").src=mmWav(samples,data.rate);
    const canvas=get(".mm-spec");canvas.width=data.frames;canvas.height=65;
    const ctx=canvas.getContext("2d"), map=ctx.createImageData(data.frames,65);
    for(let t=0;t<data.frames;t++) for(let f=0;f<65;f++){
      const v=spec[t*65+f]/255;map.data.set([24+221*v,17+189*v*v,40+167*v,255],4*((64-f)*data.frames+t));
    }
    ctx.putImageData(map,0,0);
    const gallery=get(".mm-gallery");gallery.replaceChildren();
    const order=[0,1,2].sort((a,b)=>data.scores[b]-data.scores[a]);
    for(const i of order){
      const row=document.createElement("div"), tile=document.createElement("canvas");
      tile.width=tile.height=12;
      tile.setAttribute("aria-hidden","true");
      const g=tile.getContext("2d"), pixels=unpack(data.icons[i],144);
      g.fillStyle="#30283f";g.fillRect(0,0,12,12);g.fillStyle="#dcc9ff";
      pixels.forEach((v,k)=>{if(v)g.fillRect(k%12,Math.floor(k/12),1,1);});
      const label=document.createElement("span"),name=document.createElement("strong");name.textContent=data.names[i];
      const separate=document.createElement("small");separate.textContent="Звук "+mathFmt(data.audio[i])+" · текст "+(data.words?mathFmt(data.text[i]):"нет слов");
      const total=document.createElement("b");total.textContent=data.active?mathFmt(data.scores[i]):"—";
      label.append(name,separate);row.append(tile,label,total);gallery.append(row);
    }
    get(".nl-trace").textContent=data.active ?
      "Косинусное сходство измеряется от −1 до 1. "+(data.scores[order[0]]-data.scores[order[1]]<.025?"Первые два изображения почти равны по сходству.":"Наибольшее сходство у пиктограммы «"+data.names[order[0]]+"».") :
      "Для запроса получился нулевой вектор. Проверь знакомые слова и долю звука.";
  }
  async function run(){
    if(busy)return;
    if(!fields.seed.value || !fields.seed.validity.valid){status.textContent="Введи целый seed от 0 до 9999.";return;}
    busy=button.disabled=true;get("audio").pause();results.hidden=log.hidden=true;
    status.textContent="Python готовит обучающие пары и сравнивает запрос с изображениями…";
    const s=settings(),code=editor.value;
    try{
      const r=await api("/api/ai/workspace","POST",{mode:"terminal",script:"experiment.py",cwd:"",
        stdin:JSON.stringify({kind:+s.kind,seed:+s.seed,text:s.text,noise:+s.noise,weight:+s.weight}),
        files:{"experiment.py":driver,"encoder.py":code}});
      if(!panel.isConnected)return;
      const marker="\nMM_RESULT=",pos=r.stdout.lastIndexOf(marker);
      log.textContent=[(pos<0?r.stdout:r.stdout.slice(0,pos)).trimEnd(),r.stderr.trimEnd()].filter(Boolean).join("\n");log.hidden=!log.textContent;
      if(!r.ok)throw Error(r.detail);
      if(pos<0)throw Error("Python завершился без результата поиска.");
      draw(JSON.parse(r.stdout.slice(pos+marker.length)));results.hidden=false;
      status.textContent=code===editor.value && JSON.stringify(s)===JSON.stringify(settings())?"Готово. Прослушай сигнал и сравни вклад звука и текста.":"Показан результат с настройками на момент запуска.";
    }catch(error){status.textContent=error.message;}
    finally{busy=false;button.disabled=false;}
  }
  Object.values(fields).forEach(el=>el.addEventListener("input",save));
  editor.maxLength=48000-driver.length;
  bindSourceEditor(editor,typeof draft?.code==="string"?draft.code:starter,"python",save,run);
  button.onclick=run;editor.disabled=button.disabled=false;
  if(typeof draft?.code==="string")status.textContent="Черновик восстановлен. Запусти опыт для нового расчёта.";else await run();
}

function mountMmPage(panel) {
  const halls=["А","Б","В"], columns=["Этаж","Стойка"];
  const cells=[["2","12"],["3","17"],["1","7"]];
  panel.innerHTML='<div class="mm-settings"><label>Зал <select aria-label="Зал"></select></label>'+
    '<label>Поле <select aria-label="Поле"></select></label></div>'+
    '<table class="mm-document"><caption>Справочная · расписание, стр. 2</caption>'+
    '<thead><tr><th scope="col">Зал</th><th scope="col">Этаж</th><th scope="col">Стойка</th></tr></thead><tbody></tbody></table>'+
    '<output class="math-live" aria-live="polite"></output>';
  const [hall,field]=panel.querySelectorAll("select");
  halls.forEach((h,i)=>hall.add(new Option(h,i)));
  columns.forEach((v,i)=>field.add(new Option(v,i)));
  hall.value=field.value="1";
  function draw(){
    const y=Number(hall.value),x=Number(field.value);
    panel.querySelector("tbody").innerHTML=cells.map((row,r)=>'<tr><th scope="row">'+halls[r]+'</th>'+
      row.map((v,c)=>'<td class="'+(r===y&&c===x?"mm-evidence":"")+'">'+v+'</td>').join("")+'</tr>').join("");
    panel.querySelector("output").textContent="Зал "+halls[y]+", "+columns[x].toLowerCase()+" — "+cells[y][x]+". Источник: справочная, стр. 2, область r"+(y+1)+"c"+(x+2)+".";
  }
  panel.addEventListener("change",draw);draw();
}
