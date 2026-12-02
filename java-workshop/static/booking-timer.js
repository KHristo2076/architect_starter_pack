"use strict";

function mountBookingTimer(panel) {
  panel.innerHTML = `<h3>Настрой время брони</h3>
    <p>Платёж придёт на седьмой минуте. Передвинь срок и посмотри, какой узел может сработать первым. В этом примере движок обрабатывает события без задержки.</p>
    <label>Срок брони в минутах <input type="range" min="3" max="10" value="10" step="1"></label>
    <div class="booking-clock"><div class="booking-window"></div><span class="booking-payment">7 мин · оплата</span></div>
    <output aria-live="polite"></output>
    <p>Скачай модель и открой её в Camunda Modeler. Выбранное время попадёт в граничный таймер задачи «Дождаться оплаты».</p>
    <button class="btn secondary" type="button">Скачать мою модель BPMN</button>
    <p class="timer-status" role="status"></p>`;
  const input = panel.querySelector("input");
  const button = panel.querySelector("button");
  const status = panel.querySelector(".timer-status");
  function draw() {
    const n = Number(input.value);
    const outcome = n > 7 ? "Оплата принята, процесс сверяет сумму." :
      n < 7 ? "Таймер прерывает ожидание, процесс освобождает место." :
      "Срок и платёж совпали. Исход зависит от того, какое событие движок обработает первым.";
    panel.querySelector(".booking-window").style.width = (10 * n) + "%";
    panel.querySelector("output").textContent = n + " мин · PT" + n + "M. " + outcome;
    status.textContent = "";
  }
  input.oninput = draw;
  draw();
  button.onclick = async () => {
    const minutes = Number(input.value);
    button.disabled = true;
    try {
      const response = await fetch("/assets/ticketflow-booking.bpmn");
      if (!response.ok) throw new Error();
      const model = new DOMParser().parseFromString(await response.text(), "application/xml");
      const bpmn = "http://www.omg.org/spec/BPMN/20100524/MODEL";
      const timer = model.getElementsByTagNameNS(bpmn, "boundaryEvent")[0];
      timer.setAttribute("name", minutes + " мин");
      timer.getElementsByTagNameNS(bpmn, "timeDuration")[0].textContent = "PT" + minutes + "M";
      const xml = new XMLSerializer().serializeToString(model);
      const url = URL.createObjectURL(new Blob([xml], {type:"application/xml"}));
      const link = document.createElement("a");
      link.href = url;
      link.download = "booking.bpmn";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = "Модель со сроком " + minutes + " мин готова.";
    } catch {
      status.textContent = "Не удалось получить модель. Проверь соединение с локальным курсом и повтори.";
    } finally { button.disabled = false; }
  };
}
