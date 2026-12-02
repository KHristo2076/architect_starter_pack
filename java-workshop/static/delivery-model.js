"use strict";

function mountDeliveryModel(panel) {
  panel.innerHTML = `<h3>Что переживёт замену контейнера?</h3>
    <p>Касса находит учебную базу в сети Compose по имени <code>db</code>. При каждой продаже база пишет бронь в подключённый том, а копию номера — в диагностический файл внутри контейнера. Перед заменой предскажи, где останется номер.</p>
    <div class="delivery-path" aria-label="Путь запроса"><span>Касса</span><span>Имя в сети <b>db</b></span><span data-box></span></div>
    <dl class="delivery-storage">
      <div><dt>Образ</dt><dd>postgres:17</dd><small>Исходные файлы программы</small></div>
      <div><dt>Слой контейнера</dt><dd data-layer></dd><small>Диагностика в /tmp/sales.log</small></div>
      <div><dt>Именованный том</dt><dd data-volume></dd><small>Брони в данных PostgreSQL</small></div>
    </dl>
    <div class="model-toggle" role="group" aria-label="Действия учебной модели">
      <button type="button" class="btn secondary" data-action="sell">Записать бронь</button>
      <button type="button" class="btn secondary" data-action="restart">Перезапустить контейнер</button>
      <button type="button" class="btn secondary" data-action="replace">Пересоздать с тем же томом</button>
    </div><output aria-live="polite"></output>`;
  let containerNo = 1, lastFile = "", lastSale = 0;
  const write = (key, value) => { panel.querySelector(key).textContent = value; };
  function draw(message) {
    write("[data-box]", "Контейнер БД №" + containerNo);
    write("[data-layer]", lastFile || "Файла пока нет");
    write("[data-volume]", lastSale ? "Броней: " + lastSale + " · последняя B-" + lastSale : "Броней пока нет");
    write("output", message);
  }
  for (const button of panel.querySelectorAll("[data-action]")) {
    button.onclick = () => {
      if (button.dataset.action === "sell") {
        lastSale++;
        lastFile = "B-" + lastSale;
        draw("Касса получила подтверждение " + lastFile + ". Номер появился в обеих областях хранения.");
      } else if (button.dataset.action === "restart") {
        draw("Процесс запустился заново в контейнере №" + containerNo + ". Его файловый слой и подключённый том сохранились.");
      } else {
        containerNo++;
        lastFile = "";
        draw("Касса заново подключилась к db. У контейнера №" + containerNo +
          " свежий файловый слой. В каталоге данных снова доступен тот же том.");
      }
    };
  }
  draw("Начни с кнопки «Записать бронь».");
}
