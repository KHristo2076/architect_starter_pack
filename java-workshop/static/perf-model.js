"use strict";

function mountPerfModel(panel) {
  panel.innerHTML = `<h3>Сколько запросов одновременно находится в кассе?</h3>
    <p>Считаем от прибытия запроса до ответа. Время в очереди входит в замер. Представь длинный период с устойчивой нагрузкой, когда в среднем приходит и завершается одинаковое число запросов в секунду.</p>
    <label>Средняя скорость завершения, запросов/с <input type="range" data-rate min="10" max="200" value="40" step="10"></label>
    <label>Среднее время от прибытия до ответа, мс <input type="range" data-time min="20" max="1000" value="100" step="20"></label>
    <output aria-live="polite" aria-atomic="true"></output>
    <p>Число L включает ожидающих и уже обслуживаемых. Если скорость потока сохраняется, удвоение среднего времени удвоит среднее число запросов внутри кассы.</p>`;
  const rateInput = panel.querySelector("[data-rate]");
  const timeInput = panel.querySelector("[data-time]");
  const output = panel.querySelector("output");
  const format = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 2});
  function show() {
    const rate = Number(rateInput.value);
    const ms = Number(timeInput.value);
    const seconds = format.format(ms / 1000);
    const concurrent = format.format(rate * ms / 1000);
    rateInput.setAttribute("aria-valuetext", rate + " запросов в секунду");
    timeInput.setAttribute("aria-valuetext", ms + " миллисекунд");
    output.textContent = ms + " мс = " + seconds + " с. Закон Литтла: L = λ × W = " +
      rate + " запр./с × " + seconds + " с = " + concurrent + " запр. в среднем.";
  }
  rateInput.oninput = timeInput.oninput = show;
  show();
}
