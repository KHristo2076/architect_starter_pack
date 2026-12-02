"use strict";

function mountGroupModel(panel) {
  panel.innerHTML = `<h3>Кому достанутся три партиции?</h3>
    <p>Один топик, одна группа. Для этой модели распределяем партиции по кругу, начиная с читателя A.</p>
    <label>Читателей в группе <select><option>1</option><option selected>2</option><option>3</option><option>4</option></select></label>
    <div class="group-workers" aria-live="polite"></div>`;
  const count = panel.querySelector("select");
  const workers = panel.querySelector(".group-workers");
  function draw() {
    workers.replaceChildren();
    const n = Number(count.value);
    for (let i = 0; i < n; i++) {
      const owned = [0,1,2].filter(partition => partition % n === i);
      const card = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = "Читатель " + "ABCD"[i];
      const parts = document.createElement("span");
      parts.textContent = owned.length ? owned.map(p => "P" + p).join(" · ") : "Ждёт партицию";
      card.append(label,parts);
      workers.append(card);
    }
  }
  count.onchange = draw;
  draw();
}
