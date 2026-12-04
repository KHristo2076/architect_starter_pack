"use strict";

const subjectIntroductions = {
  "llm-rag": "Собери справочную билетной кассы. Научишься передавать модели документы, находить нужное правило по смыслу и по словам, проверять цитаты и измерять цену подтверждённого ответа. Для задач пригодятся Python, NumPy и скалярное произведение.",
  "multimodal-audio": "Построй голосовую справочную. Сначала разберёшь звук на частоты и слова, затем свяжешь речь, подписи и изображения. В итоговой работе справочная найдёт ячейку документа и вернёт ответ с указанием источника. Для практики пригодятся NumPy, softmax и внимание.",
  "vision-generative": "Пройди путь от одного пикселя до генерации изображений, видео и 3D-сцен. Научишь свёрточный фильтр замечать границы, сравнишь рамки и маски, а затем напишешь шаг, который проявляет фигуру из шума. Для практики пригодятся массивы NumPy и градиенты из курса «Нейросети с нуля».",
  "llm-training": "Пройди путь одной модели от чтения журналов до ответа клиенту. В лаборатории ты сможешь менять Python-код и сравнивать вероятности слов до и после каждого этапа обучения. Пригодятся токены, softmax и причинное внимание из курса «NLP и Transformers».",
  "nlp-transformers": "Сначала закодируй фразу и угадай следующее слово по частотам. Затем собери контекст из запросов, ключей и значений и напиши собственный блок Transformer на NumPy. Пригодятся матричное умножение и softmax из курса «Нейросети с нуля».",
  "neural-networks": "Проведи сигнал от двух датчиков через нейроны, найди вес, который вызвал ошибку, и обучи свою сеть на NumPy. Для старта пригодятся циклы Python и умение читать таблицы. Формы матриц и производные разберём на числах.",
  "ai-data-ml": "Подготовь данные, сравни модели с простым ориентиром и построй рекомендательную выдачу. В практикуме доступны Python, pandas, NumPy, SQLite и scikit-learn.",
  "ai-math": "Начни с арифметики и чтения формул. Затем разберись с векторами, вероятностью и градиентом на числах, графиках и в Python. В итоговой работе ты обучишь модель задержки и сравнишь её прогнозы с простым ориентиром. Для заданий с кодом пригодятся списки и циклы.",
};

function subjectReading(id) {
  if (id === "llm-rag") {
    const links = [
      {title: "AI Engineering from Scratch · LLM Engineering", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/11-llm-engineering"},
      {title: "Lewis и соавт. · Retrieval-Augmented Generation", url: "https://arxiv.org/abs/2005.11401"},
      {title: "BEIR · наборы задач для оценки поиска", url: "https://github.com/beir-cellar/beir"}
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "multimodal-audio") {
    const links = [
      {title: "AI Engineering from Scratch · речь и звук", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/06-speech-and-audio"},
      {title: "AI Engineering from Scratch · мультимодальные модели", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/12-multimodal-ai"},
      {title: "Distill · выравнивание последовательностей в CTC", url: "https://distill.pub/2017/ctc/"}
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "vision-generative") {
    const links = [
      {title: "AI Engineering from Scratch · компьютерное зрение", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/04-computer-vision"},
      {title: "AI Engineering from Scratch · генеративные модели", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/08-generative-ai"},
      {title: "Stanford CS231n · свёрточные сети", url: "https://cs231n.github.io/convolutional-networks/"}
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "llm-training") {
    const links = [
      {title: "AI Engineering from Scratch · LLM", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/10-llms-from-scratch"},
      {title: "nanoGPT · код предобучения", url: "https://github.com/karpathy/nanoGPT"},
      {title: "InstructGPT · обучение на обратной связи", url: "https://arxiv.org/abs/2203.02155"},
      {title: "DPO · обучение на предпочтениях", url: "https://arxiv.org/abs/2305.18290"}
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "nlp-transformers") {
    const links = [
      {title: "AI Engineering from Scratch · NLP", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/05-nlp-foundations-to-advanced"},
      {title: "AI Engineering from Scratch · Transformers", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/07-transformers-deep-dive"},
      {title: "Harvard NLP · The Annotated Transformer", url: "https://nlp.seas.harvard.edu/annotated-transformer/"}
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "neural-networks") {
    const links = [
      {title: "AI Engineering from Scratch · Deep Learning Core", url: "https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/03-deep-learning-core"},
      {title: "Stanford CS231n · нейроны и слои", url: "https://cs231n.github.io/neural-networks-1/"},
      {title: "Micrograd · движок автодифференцирования на Python", url: "https://github.com/karpathy/micrograd"},
    ];
    return `<details class="ai-sources"><summary>Статьи и исходный код</summary><div class="ai-source-links">${aiLinks(links)}</div></details>`;
  }
  if (id === "ai-data-ml") return `<details class="ai-sources"><summary>Дополнительные материалы для офлайн-работы</summary><div class="ai-source-links"><a class="text-link" href="/ai-ml/index.html">Локальная библиотека Phase 2</a><a class="text-link" href="/ai-ml/ml-fundamentals.zip" download>Скачать исходники · ZIP</a></div></details>`;
  return `<details class="ai-sources"><summary>Книга и материалы курса</summary><p>Для прохождения курса достаточно материалов уроков. Номера глав относятся к книге Марка Питера Дайзенрота, Алдо Фейсала и Ченг Сун Онга, если захочешь подробнее разобрать тему.</p>
    <div class="ai-source-links">${aiLinks([{title:"Mathematics for Machine Learning · книга и ноутбуки авторов",url:"https://mml-book.github.io/"},{title:"OSSU Data Science · программа на GitHub",url:"https://github.com/ossu/data-science"},{title:"AI Engineering from Scratch · Math Foundations",url:"https://github.com/rohitg00/ai-engineering-from-scratch/tree/main/phases/01-math-foundations"}])}</div></details>`;
}

function subjectCoursePage(subject, openModule) {
  const title = pageTitles[subject.id];
  const {lessons, blocks} = subject;
  const next = lessons.find(l => !record(l.id).passed);
  const chapters = blocks.map(block => `<details class="course-stage ai-module" id="module-${esc(block.id)}" ${openModule === block.id ? "open" : ""}>
    <summary>${aiTopicIcon(block.id)}<div><h3>${esc(block.title)}</h3><span>${lessonsLabel(block.lessons.length)} · ${countDone(block.lessons)} пройдено</span></div>${icon("down","push chev")}</summary>
    <div class="course-stage-content"><p>${esc(block.description)}</p>${block.lessons.map(lessonRow).join("")}</div></details>`).join("");
  return `<a class="text-link" href="#ai">К программе AI-инженера</a>
    ${heading(title, subjectIntroductions[subject.id])}
    <div class="ai-course-actions">${next ? `<a class="btn primary" href="${pathTo(next)}">${countDone(lessons) ? "Продолжить обучение" : "Начать обучение"}</a>` : "Все уроки пройдены"}
    <a class="btn secondary" href="${pathTo(lessons.at(-1))}">Итоговая работа</a>${subjectLabLink(subject.id)}<span class="meta">${lessonsLabel(lessons.length)}</span></div>
    <div class="course-stages">${chapters}</div>
    ${subjectReading(subject.id)}`;
}

const mathFmt = n => new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 3}).format(Math.abs(n) < .0005 ? 0 : n);
const ink = "var(--deep)", green = "var(--green)", gray = "var(--sub)";
function mathPlot(bounds, labels, equalUnits) {
  const [xmin,xmax,ymin,ymax] = bounds;
  const xScale = equalUnits ? Math.min(350/(xmax-xmin), 234/(ymax-ymin)) : 350/(xmax-xmin);
  const yScale = equalUnits ? xScale : 234/(ymax-ymin);
  const x = v => 214 + (v-(xmax+xmin)/2)*xScale;
  const y = v => 145 - (v-(ymax+ymin)/2)*yScale;
  const parts = [];
  const line = (a,b,c,d,color=ink,width=2,dash="") => parts.push(`<line x1="${x(a)}" y1="${y(b)}" x2="${x(c)}" y2="${y(d)}" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash}"/>`);
  const dot = (a,b,color=ink) => parts.push(`<circle cx="${x(a)}" cy="${y(b)}" r="4" fill="${color}"/>`);
  const arrow = (a,b,color=ink) => {
    line(0,0,a,b,color,3);
    const angle=Math.atan2(-b,a), px=x(a), py=y(b);
    if (a || b) parts.push(`<path d="M ${px} ${py} l ${-9*Math.cos(angle-.45)} ${-9*Math.sin(angle-.45)} L ${px-9*Math.cos(angle+.45)} ${py-9*Math.sin(angle+.45)} Z" fill="${color}"/>`);
    else dot(0,0,color);
  };
  const curve = (fn,color=ink) => {
    const points = Array.from({length:181},(_,i)=> { const v=xmin+i*(xmax-xmin)/180; return x(v)+","+y(fn(v)); });
    parts.push(`<polyline points="${points.join(" ")}" fill="none" stroke="${color}" stroke-width="2.5"/>`);
  };
  const axisX = Math.max(ymin,Math.min(0,ymax)), axisY = Math.max(xmin,Math.min(0,xmax));
  function ticks(lo,hi) {
    const raw=(hi-lo)/6, unit=10**Math.floor(Math.log10(raw));
    const step=([1,2,5,10].find(v=>v*unit>=raw))*unit;
    const values=[];
    for(let i=Math.ceil(lo/step);i<=Math.floor(hi/step);i++) values.push(i*step);
    return values;
  }
  const labelsSvg=[];
  for (const t of ticks(xmin,xmax)) {
    line(t,ymin,t,ymax,"var(--line)",1);
    labelsSvg.push(`<text x="${x(t)}" y="${y(ymin)+14}" text-anchor="middle">${mathFmt(t)}</text>`);
  }
  for (const t of ticks(ymin,ymax)) {
    line(xmin,t,xmax,t,"var(--line)",1);
    labelsSvg.push(`<text x="${x(xmin)-6}" y="${y(t)+3}" text-anchor="end">${mathFmt(t)}</text>`);
  }
  line(xmin,axisX,xmax,axisX,gray,1); line(axisY,ymin,axisY,ymax,gray,1);
  function svg() {
    return `<svg viewBox="${x(xmin)-39} 0 ${x(xmax)-x(xmin)+65} 305" role="img" aria-label="${esc(labels.join(", "))}"><defs><clipPath id="math-frame"><rect x="${x(xmin)-2}" y="${y(ymax)-2}" width="${xScale*(xmax-xmin)+4}" height="${yScale*(ymax-ymin)+4}"/></clipPath></defs><g clip-path="url(#math-frame)">${parts.join("")}</g>${labelsSvg.join("")}
    <text x="214" y="298" text-anchor="middle">${esc(labels[0])}</text><text x="${x(xmin)}" y="15">${esc(labels[1])}</text></svg>`;
  }
  return {line,dot,arrow,curve,svg};
}

const mathExperiments = {
  cvNoise: {
    controls: [["Накопленная доля сигнала",0,1,.01,.5],["Шум ε",-1,1,.05,-.6]],
    bounds: [0,1,-1.1,1.4], axes: ["Доля сигнала","Значение пикселя"],
    legend: "Кривая построена для яркости 0,8 и выбранного шума. Точка показывает пиксель при выбранной доле сигнала.",
    draw(g,[alpha,noise]) {
      const pixel = a => Math.sqrt(a)*.8 + Math.sqrt(1-a)*noise;
      g.curve(pixel,ink);
      g.dot(alpha,pixel(alpha),green);
      return "Вклад сигнала " + mathFmt(Math.sqrt(alpha)*.8) + ", вклад шума " + mathFmt(Math.sqrt(1-alpha)*noise) + ". Сумма " + mathFmt(pixel(alpha)) + ".";
    },
  },
  llmDpo: {
    controls: [["Изменение разрыва Δ", -3, 3, 0.1, 0], ["Коэффициент β", 0, 2, 0.1, 1]],
    bounds: [-3, 3, 0, 6.1], axes: ["Разрыв Δ", "Потеря DPO"],
    legend: "Кривая показывает потерю на одной паре. Точка отмечает выбранный разрыв. Подвигай β и посмотри, как меняется наклон кривой в нуле.",
    draw(g, [delta, beta]) {
      const loss = x => Math.log1p(Math.exp(-beta*x));
      g.curve(loss, ink);
      g.dot(delta, loss(delta));
      return "Потеря " + mathFmt(loss(delta)) + ". Производная по Δ равна " + mathFmt(-beta/(1+Math.exp(beta*delta))) + ".";
    },
  },
  llmQuant: {
    controls: [["Биты на вес", 2, 5, 1, 3], ["Исходный вес", -1, 1, 0.01, 0.5]],
    bounds: [-1, 1, -1.1, 1.1], axes: ["Исходный вес", "После округления"],
    legend: "Диагональ передаёт вес точно. Ступени показывают доступные уровни, если максимум строки равен 1. На середине между делениями выбираем чётный код.",
    draw(g, [bits, weight]) {
      const limit = 2**(bits-1)-1, scaled = weight*limit;
      const lower = Math.floor(scaled);
      const code = Math.abs(scaled-lower-.5) < 1e-10 ? (lower % 2 === 0 ? lower : lower+1) : Math.round(scaled);
      g.line(-1,-1,1,1,gray,1,"3 3");
      for (let k=-limit; k<=limit; k++) {
        const right = Math.min(1,(k+.5)/limit);
        g.line(Math.max(-1,(k-.5)/limit),k/limit,right,k/limit,ink);
        if (k<limit) g.line(right,k/limit,right,(k+1)/limit,ink,1);
      }
      g.dot(weight,code/limit,green);
      return "Код " + code + ". Восстановленный вес " + mathFmt(code/limit) + ". Абсолютная ошибка " + mathFmt(Math.abs(weight-code/limit)) + ".";
    },
  },
  nlpTemperature: {
    controls: [["Температура", 0.25, 2, 0.05, 1]],
    bounds: [0.25, 2, 0, 1], axes: ["Температура", "Вероятность"],
    legend: "У первого слова логит ln 4, у второго 0. Верхняя кривая показывает шанс первого слова, нижняя — второго. Точки отмечают выбранную температуру.",
    draw(g, [tau]) {
      const first = t => 1 / (1 + Math.exp(-Math.log(4) / t));
      g.curve(first, ink);
      g.curve(t => 1 - first(t), green);
      g.dot(tau, first(tau), ink);
      g.dot(tau, 1 - first(tau), green);
      return "Первое слово: " + mathFmt(100 * first(tau)) + "%. Второе: " + mathFmt(100 * (1 - first(tau))) + "%.";
    },
  },
  nnSignal: {
    controls: [["Вес w", -2, 2, 0.25, 1], ["Смещение b", -2, 2, 0.25, -0.5], ["Показание x", -2, 2, 0.25, 1]],
    bounds: [-2, 2, -6, 6], axes: ["Значение датчика x", "Балл z"],
    legend: "Прямая показывает балл при любом входе. Точка на прямой соответствует текущему показанию датчика. Лампа включается на горизонтальной оси и выше.",
    draw(g, [w, b, x]) {
      const score = w * x + b;
      g.curve(value => w * value + b);
      g.line(x, 0, x, score, gray, 1, "4 3");
      g.dot(x, score, green);
      return `Балл ${mathFmt(w)} × ${mathFmt(x)} + (${mathFmt(b)}) = ${mathFmt(score)}. Лампа ${score >= 0 ? "горит" : "погашена"}.`;
    },
  },
  nnHinges: {
    controls: [["Порог второго узла", 0, 2, 0.25, 1], ["Выходной вес второго узла", -2, 1, 0.25, -2]],
    bounds: [-1, 3, -3, 6], axes: ["Вход x", "Выход сети"],
    legend: "Пунктир отмечает порог второго узла. До него работает только первый узел. Точка показывает выход сети при x = 2.",
    draw(g, [threshold, weight]) {
      const relu = x => Math.max(0, x);
      const predict = x => relu(x) + weight * relu(x - threshold);
      g.line(threshold, -3, threshold, 6, gray, 1, "4 3");
      g.curve(predict);
      g.dot(2, predict(2), green);
      return `При x = 2 первый узел передаёт 2, второй — ${mathFmt(relu(2 - threshold))}. Выход сети равен ${mathFmt(predict(2))}.`;
    },
  },
  nnStep: {
    controls: [["Размер шага η", 0, 2.1, 0.1, 0.5], ["Сколько обновлений", 0, 8, 1, 1]],
    bounds: [-3, 7, 0, 12], axes: ["Вес w", "Потеря L"],
    legend: "Кривая показывает потерю для каждого веса. Пунктир соединяет последовательные обновления, зелёная точка отмечает последний вес.",
    draw(g, [rate, steps]) {
      const loss = w => (w - 2) ** 2 / 2;
      let weight = 0;
      g.curve(loss);
      g.dot(weight, loss(weight));
      for (let i = 0; i < steps; i++) {
        const next = weight - rate * (weight - 2);
        g.line(weight, loss(weight), next, loss(next), gray, 1, "4 3");
        weight = next;
      }
      g.dot(weight, loss(weight), green);
      return `Обновлений: ${steps}. Вес: ${mathFmt(weight)}. Потеря: ${mathFmt(loss(weight))}.`;
    },
  },
  mlNeighbors: {
    controls:[["Положение запроса",0,10,.5,5],["Число соседей k",1,5,1,3]],bounds:[0,10,-.4,1.4],axes:["Координата маршрута","Метка класса"],
    legend:"Точки показывают обучающие маршруты. Вертикальная линия — новый запрос. Пунктир связывает его с выбранными соседями.",
    draw(g,[q,k]) {
      const rows=[[1,0],[3,0],[4,1],[7,1],[9,1]];
      const nearest=rows.slice().sort((a,b)=>Math.abs(a[0]-q)-Math.abs(b[0]-q)).slice(0,k);
      g.line(q,-.4,q,1.4,gray,1);
      for(const [x,y] of nearest) g.line(q,.5,x,y,green,1,"3 3");
      for(const [x,y] of rows) g.dot(x,y,y?green:ink);
      const ones=nearest.reduce((sum,row)=>sum+row[1],0);
      return `Соседи: ${nearest.map(([x,y])=>x+" → "+y).join(", ")}\nГолоса за 0: ${k-ones}, за 1: ${ones}. Прогноз: ${ones>k-ones?1:0}. При ничьей выбирается 0.`;
    }
  },
  mlSplit: {
    controls:[["Порог дерева",.5,5.5,.5,2.5]],bounds:[0,6,-.25,1.25],axes:["Значение признака","Метка класса"],
    legend:"Вертикальная черта делит объекты на два листа. Слева значения строго меньше порога. Объекты на границе попадают вправо.",
    draw(g,[threshold]) {
      const rows=[[1,0],[2,0],[3,1],[4,0],[5,1]];
      const groups=[rows.filter(([x])=>x<threshold),rows.filter(([x])=>x>=threshold)];
      g.line(threshold,-.25,threshold,1.25);
      for(const [x,y] of rows) g.dot(x,y,y?green:gray);
      if(groups.some(group=>!group.length)) return "Один лист пуст. Такое разбиение пропускаем.";
      const impurity=group=>{const p=group.reduce((n,row)=>n+row[1],0)/group.length;return 2*p*(1-p);};
      const weighted=groups.reduce((v,group)=>v+group.length*impurity(group)/rows.length,0);
      return `Размеры листьев: ${groups[0].length} и ${groups[1].length}. Взвешенный Джини: ${mathFmt(weighted)}.\nУменьшение неопределённости: ${mathFmt(impurity(rows)-weighted)}.`;
    }
  },
  mlThreshold: {
    controls:[["Порог тревоги",0,1,.05,.5]], bounds:[0,1,-.15,1.2],
    axes:["Балл модели","Фактическая метка"],
    legend:"Каждая точка — обращение. Справа от линии, включая границу, модель поднимет тревогу. Верхний ряд — действительно срочные обращения.",
    draw(g,[threshold]) {
      let tp=0, fp=0, fn=0, tn=0;
      for(const [score,label] of [[.1,0],[.2,1],[.4,0],[.5,0],[.65,1],[.8,1],[.95,0]]) {
        const alert=score>=threshold;
        g.dot(score,label,alert?green:gray);
        if(alert && label) tp++;
        else if(alert) fp++;
        else if(label) fn++;
        else tn++;
      }
      g.line(threshold,-.15,threshold,1.2);
      return `TP = ${tp}   FP = ${fp}   FN = ${fn}   TN = ${tn}\nPrecision = ${mathFmt(tp/(tp+fp)||0)}   Recall = ${mathFmt(tp/(tp+fn)||0)}   Тревог: ${tp+fp}`;
    }
  },
  vector: {
    controls:[["Координата x",-4,4,1,3],["Координата y",-4,4,1,2]], equalUnits:true,bounds:[-5,5,-5,5], axes:["x","y"],
    legend:"Стрелка ведёт из начала координат к наблюдению. Пунктир показывает два перпендикулярных шага.",
    draw(g,[x,y]) { g.line(0,0,x,0,green,2,"4 3"); g.line(x,0,x,y,green,2,"4 3"); g.arrow(x,y);
      return `v = (${x}, ${y})     ‖v‖ = √(${x*x} + ${y*y}) = ${mathFmt(Math.hypot(x,y))}`; }
  },
  projection: {
    controls:[["Угол оси, °",-180,180,5,0]],equalUnits:true,bounds:[-4,4,-4,4],axes:["x","y"],
    legend:"Фиолетовая стрелка — наблюдение (3, 1). Зелёная стрелка — единичная ось. Точка на оси — проекция наблюдения.",
    draw(g,[angle]) {const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t),p=3*c+s;
      g.line(-6*c,-6*s,6*c,6*s,green,1);g.arrow(3,1);g.arrow(c,s,green);g.line(3,1,p*c,p*s,gray,2,"4 3");g.dot(p*c,p*s,green);
      return `Координата вдоль оси = 3 cos θ + sin θ = ${mathFmt(p)}\nПроекция = (${mathFmt(p*c)}, ${mathFmt(p*s)})`; }
  },
  matrix: {
    controls:[["a · верх слева",-2,2,.25,1],["b · верх справа",-2,2,.25,0],["c · низ слева",-2,2,.25,0],["d · низ справа",-2,2,.25,1]],equalUnits:true,bounds:[-5,5,-5,5],axes:["Первая координата","Вторая координата"],
    legend:"Пунктир — исходный единичный квадрат. Его образ очерчен сплошным контуром. Стрелки показывают образы базисных векторов.",
    draw(g,[a,b,c,d]) {
      g.line(0,0,1,0,gray,1,"3 3");g.line(1,0,1,1,gray,1,"3 3");g.line(1,1,0,1,gray,1,"3 3");g.line(0,1,0,0,gray,1,"3 3");
      g.line(a,c,a+b,c+d);g.line(b,d,a+b,c+d,green);g.arrow(a,c);g.arrow(b,d,green);g.dot(a+b,c+d);
      return `A · (1, 1) = (${mathFmt(a+b)}, ${mathFmt(c+d)})\ndet A = ad − bc = ${mathFmt(a*d-b*c)}     Площадь = ${mathFmt(Math.abs(a*d-b*c))}`; }
  },
  hyper: {
    controls:[["Скрытая координата z",-3,3,.25,0],["Скрытая координата t",-3,3,.25,0],["Порог τ",-3,3,.25,1]],equalUnits:true,bounds:[-5,5,-5,5],axes:["x₁","x₂"],
    legend:"Прямая — срез границы в четырёх измерениях. Точка (1, 0) видна на плоскости. Её скрытые координаты выбираешь ты.",
    draw(g,[z,t,threshold]) {const shift=threshold-z+t;g.curve(x=>(shift-x)/2);g.dot(1,0,green);
      return `Граница: x₁ + 2x₂ + z − t = τ. В этом срезе x₂ = (${mathFmt(shift)} − x₁)/2.\nТочка (1, 0, ${mathFmt(z)}, ${mathFmt(t)}): балл минус порог = ${mathFmt(1-shift)}, класс ${1-shift>=0?1:0}.`; }
  },
  pca: {
    controls:[["Угол первой оси, °",-90,90,1,0]],equalUnits:true,bounds:[-4,4,-4,4],axes:["Первый признак","Второй признак"],
    legend:"Исходные точки показаны фиолетовым. Зелёные точки — восстановление по одной координате. Квадрат длины пунктирного отрезка показывает ошибку восстановления для точки.",
    draw(g,[angle]) {const t=angle*Math.PI/180,c=Math.cos(t),s=Math.sin(t);let kept=0,loss=0;
      g.line(-6*c,-6*s,6*c,6*s,green);
      for(const [x,y] of [[-2,-2],[-1,0],[1,0],[2,2]]) {const u=x*c+y*s;kept+=u*u;loss+=(x-u*c)**2+(y-u*s)**2;g.line(x,y,u*c,u*s,gray,1,"4 3");g.dot(x,y);g.dot(u*c,u*s,green);}
      return `Дисперсия проекций = ${mathFmt(kept/4)}\nСредний квадрат расстояния до оси = ${mathFmt(loss/4)}. Сумма = 4,5.`; }
  },
  bayes: {
    controls:[["Доля сбоев, %",.1,50,.1,1],["Ложная тревога, %",.1,50,.1,5]],bounds:[0,1,0,1],axes:["Доля сбоев до сигнала","Вероятность сбоя после сигнала"],
    legend:"Кривая показывает вероятность сбоя при тревоге. Зелёная точка соответствует выбранной доле сбоев. Чувствительность фиксирована на 90 %.",
    draw(g,[prior,falseRate]) {const p=prior/100,q=falseRate/100,post=v=>.9*v/(.9*v+q*(1-v));g.curve(post);g.dot(p,post(p),green);
      return `На 10 000 запусков ожидаем ${mathFmt(9000*p)} верных тревог и ${mathFmt(10000*(1-p)*q)} ложных.\nP(сбой | тревога) = ${mathFmt(100*post(p))} %.`; }
  },
  entropy: {
    controls:[["Вероятность успеха p, %",0,100,1,50]],bounds:[0,1,0,1.1],axes:["Вероятность p","Энтропия, бит"],
    legend:"Кривая показывает среднюю неожиданность исхода. Точка соответствует выбранной вероятности успеха.",
    draw(g,[percent]) {
      const term = p => p === 0 ? 0 : -p*Math.log2(p);
      const h = p => term(p)+term(1-p);
      const p = percent/100;
      g.curve(h);g.dot(p,h(p),green);
      return `H = −p log₂ p − (1 − p) log₂(1 − p) = ${mathFmt(h(p))} бит.\nВклад успехов = ${mathFmt(term(p))}, вклад отказов = ${mathFmt(term(1-p))}.`;
    }
  },
  secant: {
    controls:[["Точка x",-2,2,.1,1],["Шаг h",.05,1.5,.05,1]],bounds:[-3,4,-1,13],axes:["x","f(x)"],
    legend:"Кривая — f(x) = x². Зелёная секущая проходит через две точки. Пунктир — касательная в первой точке.",
    draw(g,[x,h]) {const k=2*x+h;g.curve(t=>t*t);g.line(-4,x*x+2*x*(-4-x),4,x*x+2*x*(4-x),gray,2,"4 3");g.line(-4,x*x+k*(-4-x),4,x*x+k*(4-x),green);
      g.dot(x,x*x);g.dot(x+h,(x+h)**2,green);return `Наклон секущей = 2x + h = ${mathFmt(k)}\nПроизводная в x равна 2x = ${mathFmt(2*x)}. Расхождение = ${mathFmt(h)}.`; }
  },
  descent: {
    controls:[["Размер шага η",0,1.1,.05,.25],["Число обновлений",0,6,1,1]],bounds:[-5,8,-1,16],axes:["Вес w","Потеря L(w)"],
    legend:"Кривая — L(w) = (w − 2)². Соединённые точки показывают шаги из w = 0. Числа под графиком включают точки за границей окна.",
    draw(g,[eta,n]) {let w=0;g.curve(x=>(x-2)**2);g.dot(0,4);
      for(let i=0;i<n;i++){const next=w-eta*2*(w-2);g.line(w,(w-2)**2,next,(next-2)**2,green,1.5,"3 3");g.dot(next,(next-2)**2,green);w=next;}
      return `После ${n} обновлений w = ${mathFmt(w)}, L = ${mathFmt((w-2)**2)}, dL/dw = ${mathFmt(2*(w-2))}.`; }
  },
  fit: {
    controls:[["Наклон w, с на изображение",-1,3,.1,1],["Смещение b, с",-2,3,.1,0]],bounds:[-1,4,-2,8],axes:["x, число изображений","y, время в секундах"],
    legend:"Три точки — замеры. Прямая — прогноз. Пунктир от прямой до точки показывает ошибку на данном размере пакета.",
    draw(g,[w,b]) {let sum=0;g.curve(x=>w*x+b);for(const [x,y] of [[0,1],[1,3],[2,5]]){const pred=w*x+b;sum+=(pred-y)**2;g.line(x,y,x,pred,green,2,"4 3");g.dot(x,y,green);}
      return `ŷ = ${mathFmt(w)} · x + (${mathFmt(b)})\nMSE = Σ(ŷ − y)² / 3 = ${mathFmt(sum/3)} с²`; }
  }
};

function mountMathExperiment(panel, name) {
  const spec = mathExperiments[name];
  panel.innerHTML = `<figure><div class="math-chart"></div><figcaption>${esc(spec.legend)}</figcaption></figure>
    <div class="math-sliders">${spec.controls.map(([label,min,max,step,start])=>`<label><span>${esc(label)}</span><output></output><input aria-label="${esc(label)}" type="range" min="${min}" max="${max}" step="${step}" value="${start}"></label>`).join("")}</div>
    <output class="math-live" aria-live="polite"></output><button class="btn secondary" type="button">Сбросить значения</button>`;
  const inputs = [...panel.querySelectorAll("input")];
  function draw() {
    const values=inputs.map(input=>Number(input.value));
    inputs.forEach((input,i)=>{input.previousElementSibling.textContent=mathFmt(values[i]);});
    const chart=mathPlot(spec.bounds,spec.axes,spec.equalUnits);
    panel.querySelector(".math-live").textContent=spec.draw(chart,values);
    panel.querySelector(".math-chart").innerHTML=chart.svg();
  }
  panel.addEventListener("input",draw);
  panel.querySelector("button").onclick=()=>{inputs.forEach((input,i)=>{input.value=spec.controls[i][4];});draw();};
  draw();
}
