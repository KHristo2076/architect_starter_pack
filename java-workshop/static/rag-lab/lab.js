"use strict";

function mountRagWindows(panel) {
  const words="Регламент действует с мая. Касса Север закрывается в 20:00. Касса Юг работает до 22:30.".split(" ");
  panel.innerHTML='<div class="math-sliders"><label>Слов в окне <output></output><input type="range" min="4" max="10" value="6"></label><label>Перекрытие <output></output><input type="range" min="0" max="3" value="0"></label></div>'+
    '<div class="rag-windows"></div><output class="math-live" aria-live="polite"></output>';
  const [width,overlap]=panel.querySelectorAll("input");
  function draw(){
    const w=Number(width.value),o=Number(overlap.value);let whole=0;
    width.previousElementSibling.textContent=w;overlap.previousElementSibling.textContent=o;
    const rows=[];
    for(let i=0;i<words.length;i+=w-o){
      const end=Math.min(words.length,i+w);
      if(i<=4 && end>=9) whole++;
      rows.push('<p><code>['+i+':'+end+')</code> '+words.slice(i,end).map((s,j)=>j+i>=4&&j+i<9?'<mark>'+s+'</mark>':s).join(" ")+'</p>');
      if(end===words.length)break;
    }
    panel.querySelector(".rag-windows").innerHTML=rows.join("");
    panel.querySelector(".math-live").textContent="Всего окон: "+rows.length+". Окон с полным утверждением о кассе Север: "+whole+".";
  }
  panel.addEventListener("input",draw);draw();
}

function mountRagThreshold(panel){
  const cases=[[.94,true],[.85,true],[.78,false],[.70,true],[.58,false],[.30,false]];
  panel.innerHTML='<div class="math-sliders"><label>Минимальная оценка для ответа <output></output><input type="range" min="0" max="1" step=".01" value=".65"></label></div><div class="rag-threshold"></div><output class="math-live" aria-live="polite"></output>';
  const input=panel.querySelector("input");
  function draw(){
    const t=+input.value, accepted=cases.filter(([score])=>score>=t);
    input.previousElementSibling.textContent=mathFmt(t);
    panel.querySelector(".rag-threshold").innerHTML=cases.map(([score,ok])=>'<span class="'+(score>=t?'rag-on':'')+'">'+mathFmt(score)+' · '+(ok?'верный':'ошибка')+'</span>').join("");
    const correct=accepted.filter(([,ok])=>ok).length;
    panel.querySelector(".math-live").textContent="Ответов "+accepted.length+" из "+cases.length+". Покрытие "+mathFmt(100*accepted.length/cases.length)+"%. Точность среди выданных: "+(accepted.length?mathFmt(100*correct/accepted.length)+"%":"нет ответов")+".";
  }
  input.addEventListener("input",draw);draw();
}

async function mountRagLab(main,origin,tab){
  const back=origin?pathTo(origin,tab==="practice"?"practice":"theory"):"#ai-course/llm-rag";
  main.innerHTML='<nav class="workspace-back"><a class="text-link" href="'+back+'">'+(origin?'Вернуться к уроку «'+esc(origin.title)+'»':'К курсу «LLM-приложения и RAG»')+'</a></nav>'+
    heading("Лаборатория RAG","Задай вопрос билетной кассе. Измени справочник, размер окна или Python-код и проследи, из какого фрагмента появился ответ.")+
    '<div class="nl-layout rag-lab"><section class="nl-panel"><h2>Вопрос и документы</h2>'+
    '<label class="rag-field">Вопрос <input id="rag-query" maxlength="160" value="Во сколько закрывается касса Север?"></label>'+
    '<div class="rag-presets"></div><details class="hints"><summary>Редактировать справочник</summary><label class="rag-field">Документы с заголовками # <textarea id="rag-source" rows="9" maxlength="2400"></textarea></label></details>'+
    '<div class="math-sliders">'+[["width","Слов в окне",4,32,14],["overlap","Перекрытие",0,13,4],["budget","Бюджет в словах",0,80,32]].map(([id,title,min,max,v])=>'<label>'+title+' <output></output><input id="rag-'+id+'" type="range" min="'+min+'" max="'+max+'" value="'+v+'"></label>').join("")+'</div>'+
    '<label><input id="rag-rerank" type="checkbox" checked> Уточнять порядок по объекту и полю вопроса</label>'+
    '<div class="lesson-actions"><button id="rag-run" class="btn primary" disabled>'+icon("play")+'Запустить Python</button></div>'+
    codeEditorMarkup({file:"pipeline.py",runtime:"Python · NumPy"})+
    '<details class="hints"><summary>Как устроен поиск и как его изменить</summary><p>BM25 сравнивает слова. Второй индекс строит восьмимерное или меньшее пространство LSA из фрагментов и семи учебных групп слов. Функция fuse объединяет два списка, pack выбирает окна для контекста. Попробуй вернуть из fuse только lexical_ids или изменить бюджет.</p>'+
    '<p>Локальный читатель извлекает целое предложение о времени открытия, закрытия кассы Север или Юг либо о сроке возврата билета. Он сверяет значения только в переданном контексте. Формат предложений виден в справочнике. Для опыта с конфликтом добавь отдельный документ с предложением «Касса Север закрывается в 19:00.» и увеличь бюджет.</p>'+
    '<a class="text-link" href="/rag-lab/experiment.py" target="_blank" rel="noopener">Код индексов и извлечения цитат</a></details><pre id="rag-log" class="workspace-output" hidden></pre></section>'+
    '<section class="nl-panel"><h2>Ответ справочной</h2><p id="rag-status" role="status">Загружаем эксперимент…</p><div id="rag-results" hidden>'+
    '<div class="nl-trace rag-answer"></div><div class="rag-cites"></div><h2>Путь фрагментов</h2><p class="rag-summary"></p><div class="rag-trace"></div>'+
    '<details class="hints"><summary>Контекст для языковой модели</summary><p>Здесь видны вопрос и фрагменты в порядке передачи читателю. Этот снимок можно отправить своей локальной модели через Ollama и сравнить её ответ с извлечённым выше.</p><pre class="rag-payload"></pre>'+
    '<div class="lesson-actions"><button class="btn secondary" id="rag-export">Скачать context.json</button><a class="btn secondary" href="/rag-lab/generate.py" download="generate.py">Скачать generate.py</a></div>'+
    '<p>Сохрани оба файла в одной папке. Если на компьютере запущена Ollama, укажи имя установленной модели в команде <code>python3 generate.py context.json ИМЯ_МОДЕЛИ</code>. Клиент сверяет структуру ответа и присутствие цитат; связь вывода с текстом проверь по смыслу.</p></details></div></section></div>';
  const panel=main.querySelector(".rag-lab"),get=s=>panel.querySelector(s);
  const query=get("#rag-query"),source=get("#rag-source"),editor=get("#source"),button=get("#rag-run"),rerank=get("#rag-rerank");
  const sliders=["width","overlap","budget"].map(k=>get("#rag-"+k)),[width,overlap,budget]=sliders;
  const status=get("#rag-status"),results=get("#rag-results"),log=get("#rag-log");
  editor.disabled=true;
  let starter,driver,handbook,busy=false;
  try{
    [starter,driver,handbook]=await Promise.all(["pipeline.py","experiment.py","handbook.txt"].map(async file=>{
      const res=await fetch("/rag-lab/"+file);
      if(!res.ok)throw Error("Не удалось загрузить файлы лаборатории.");
      return res.text();
    }));
  }catch(error){status.textContent=error.message;return;}
  if(!panel.isConnected)return;
  const draft=workspaceStorage("rag-search-v1");
  source.value=typeof draft?.source==="string"?draft.source:handbook;
  if(typeof draft?.question==="string")query.value=draft.question;
  if(typeof draft?.rerank==="boolean")rerank.checked=draft.rerank;
  for(const [i,key] of ["width","overlap","budget"].entries()){
    if(key==="overlap")overlap.max=+width.value-1;
    if(Number.isInteger(draft?.[key]))sliders[i].value=draft[key];
  }
  const settings=()=>({question:query.value,source:source.value,width:+width.value,overlap:+overlap.value,budget:+budget.value,rerank:rerank.checked});
  function labels(){
    overlap.max=+width.value-1;
    sliders.forEach(el=>el.previousElementSibling.textContent=el.value);
  }
  function save(){
    labels();
    if(!workspaceStorage("rag-search-v1",{...settings(),code:editor.value}))status.textContent="Не удалось сохранить черновик в браузере.";
    else if(!busy)status.textContent=results.hidden?"Запусти опыт с новыми данными.":"Показан предыдущий запуск. Пересчитай результат после изменения.";
  }
  labels();
  const presets=[["Часы","Во сколько закрывается касса Север?"],["Возврат","За сколько минут можно сдать билет?"],["Парковка","Сколько стоит парковка?"]];
  for(const [label,value] of presets){const b=document.createElement("button");b.type="button";b.className="btn secondary";b.textContent=label;b.onclick=()=>{query.value=value;save();};get(".rag-presets").append(b);}
  get(".rag-cites").onclick=event=>{
    const cite=event.target.closest(".rag-cite");
    if(!cite)return;
    const detail=document.getElementById(cite.getAttribute("aria-controls"));
    if(detail){detail.open=true;detail.querySelector("summary").focus();}
  };
  function draw(d,question){
    const texts=list=>Array.isArray(list)&&list.every(x=>typeof x==="string");
    if(!["answer","conflict","missing"].includes(d.state)||!Number.isInteger(d.total)||!texts(d.context)||!Array.isArray(d.evidence)||!Array.isArray(d.trace)||
        d.state==="answer"&&typeof d.answer!=="string"||!d.evidence.every(e=>e&&typeof e.id==="string"&&typeof e.quote==="string")||
        (!Array.isArray(d.docs)||!d.docs.every(doc=>texts(doc)&&doc.length===2))||
        !d.trace.every(c=>c&&typeof c.id==="string"&&Number.isInteger(c.doc)&&c.doc>=1&&c.doc<=d.docs.length&&Number.isInteger(c.left)&&Number.isInteger(c.right)&&Number.isInteger(c.words)&&Number.isInteger(c.fused)&&[c.lex,c.dense].every(n=>n===null||Number.isInteger(n))))throw Error("Проверь формат результата Python.");
    const trace=d.trace.map(c=>{
      const [title,body]=d.docs[c.doc-1];
      return {...c,title,text:Array.from(body).slice(c.left,c.right).join("")};
    });
    get(".rag-answer").textContent=d.state==="answer"?d.answer:d.state==="conflict"?"В контексте два разных значения. Требуется уточнение.":"В контексте нет подтверждённого ответа.";
    get(".rag-cites").innerHTML=d.evidence.map(e=>{
      const i=trace.findIndex(c=>c.id===e.id);
      return '<blockquote>'+esc(e.quote)+'<footer><button type="button" class="rag-cite" aria-controls="rag-fragment-'+i+'">Открыть '+esc(e.id)+'</button></footer></blockquote>';
    }).join("");
    const spent=trace.filter(c=>d.context.includes(c.id)).reduce((n,c)=>n+c.words,0);
    get(".rag-summary").textContent="В индексе "+d.total+" фрагм. После объединения "+d.trace.length+". В контексте "+d.context.length+" фрагм., "+spent+" слов. Раскрой фрагмент, чтобы сверить текст.";
    get(".rag-trace").innerHTML=trace.map((c,i)=>'<details id="rag-fragment-'+i+'"><summary><strong>'+esc(c.title)+'</strong> <span>'+esc(c.id)+'</span> · '+(d.context.includes(c.id)?'в контексте №'+(d.context.indexOf(c.id)+1):'пропущен')+'</summary><p>Место по BM25: '+(c.lex??'—')+' · по LSA: '+(c.dense??'—')+' · после объединения: '+c.fused+' · итоговое: '+(i+1)+'</p><p>'+esc(c.text)+'</p></details>').join("");
    const byId=new Map(trace.map(c=>[c.id,c]));
    const payload=JSON.stringify({question,sources:d.context.map(id=>{
      const {title,text}=byId.get(id);return {id,title,text};
    })},null,2);
    get(".rag-payload").textContent=payload;
    get("#rag-export").onclick=()=>{
      const url=URL.createObjectURL(new Blob([payload],{type:"application/json;charset=utf-8"}));
      const link=document.createElement("a");link.href=url;link.download="context.json";link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
  }
  async function run(){
    if(busy)return;
    const cfg=settings(),code=editor.value;
    if(!cfg.question.trim()||!cfg.source.trim()){status.textContent="Заполни вопрос и справочник.";results.hidden=true;return;}
    busy=button.disabled=true;results.hidden=log.hidden=true;status.textContent="Python нарезает справочник, строит индексы и ищет свидетельства…";
    try{
      const r=await api("/api/ai/workspace","POST",{mode:"terminal",script:"experiment.py",cwd:"",stdin:JSON.stringify(cfg),files:{"pipeline.py":code,"experiment.py":driver}});
      if(!panel.isConnected)return;
      const marker="\nRAG_RESULT=",pos=r.stdout.lastIndexOf(marker);
      log.textContent=[(pos<0?r.stdout:r.stdout.slice(0,pos)).trimEnd(),r.stderr.trimEnd()].filter(Boolean).join("\n");log.hidden=!log.textContent;
      if(!r.ok)throw Error(r.detail);
      if(pos<0)throw Error("В выводе Python отсутствует результат поиска.");
      draw(JSON.parse(r.stdout.slice(pos+marker.length)),cfg.question);results.hidden=false;
      status.textContent=code===editor.value&&JSON.stringify(settings())===JSON.stringify(cfg)?"Поиск завершён.":"Показан результат с настройками на момент запуска.";
    }catch(error){status.textContent=error.message;}finally{busy=false;button.disabled=false;}
  }
  for(const el of [source,query,rerank,...sliders])el.addEventListener("input",save);
  editor.maxLength=48000-driver.length;
  bindSourceEditor(editor,typeof draft?.code==="string"?draft.code:starter,"python",save,run);
  editor.disabled=button.disabled=false;button.onclick=run;
  if(typeof draft?.code==="string")status.textContent="Черновик восстановлен. Запусти поиск для нового расчёта.";else await run();
}

function mountRagPack(panel){
  const items=[["Общий регламент",9],["Время закрытия Севера",6],["Адрес кассы",4]];
  panel.innerHTML='<div class="math-sliders"><label>Бюджет контекста <output></output><input type="range" min="0" max="20" step="1" value="8"></label></div><div class="rag-threshold"></div><output class="math-live" aria-live="polite"></output>';
  const input=panel.querySelector("input");
  function draw(){
    let remaining=+input.value,hasFact=false;
    input.previousElementSibling.textContent=input.value;
    panel.querySelector(".rag-threshold").innerHTML=items.map(([name,cost],i)=>{
      const fits=cost<=remaining;
      if(fits){remaining-=cost;if(i===1)hasFact=true;}
      return '<span class="'+(fits?'rag-on':'')+'">'+name+' · '+cost+' · '+(fits?'включён':'пропущен')+'</span>';
    }).join("");
    panel.querySelector(".math-live").textContent="Остаток бюджета: "+remaining+". "+(hasFact?"Точное время попало в контекст.":"Свидетельства о времени в контексте нет.");
  }
  input.addEventListener("input",draw);draw();
}
