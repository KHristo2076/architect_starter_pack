"use strict";

function renderSlo(container, profile, allowedBasisPoints) {
  // Each bin contains 5,000 completed booking attempts, except the no-traffic case.
  const errors = {
    spike: [...Array(11).fill(3), 150],
    sustained: [50, 55, 65, 85, 95, 85, 90, 90, 85, 90, 95, 100],
    recovered: [...Array(11).fill(85), 3],
    quiet: Array(12).fill(0),
  }[profile];
  const attempts = profile === "quiet" ? 0 : 5000;
  const hourBad = errors.reduce((sum, value) => sum + value, 0);
  const total = 940000 + 12 * attempts, bad = 750 + hourBad;
  const allowance = Math.floor(total * allowedBasisPoints / 10000);
  const allowanceLeft = allowance - bad;
  const fmt = new Intl.NumberFormat("ru-RU", {maximumFractionDigits: 3});
  const burn = (count, n) => count * 10000 / (n * allowedBasisPoints);
  const hourRate = burn(hourBad, 12 * attempts), shortRate = burn(errors[11], attempts);
  const trigger = attempts > 0 && hourRate >= 14.4 && shortRate >= 14.4;

  function tag(type, txt, cls) {
    const elem = document.createElement(type);
    if (txt !== undefined) elem.textContent = txt;
    if (cls) elem.className = cls;
    return elem;
  }
  const numbers = tag("dl", undefined, "metrics");
  for (const [label, value] of [
    ["Успех за 30 суток", fmt.format(100 * (total - bad) / total) + "%"],
    ["Допустимо плохих попыток", fmt.format(allowance)],
    ["Плохих по журналу", fmt.format(bad)],
    [allowanceLeft >= 0 ? "Осталось в бюджете" : "Сверх бюджета", fmt.format(Math.abs(allowanceLeft))],
  ]) {
    const pair = tag("div");
    pair.append(tag("dt", label), tag("dd", value));
    numbers.append(pair);
  }
  const title = tag("h2", "Что увидит дежурный");
  const verdict = attempts === 0 ? "В обоих окнах нет попыток. Для решения о качестве бронирования нужны данные."
    : trigger ? "Сигнал сработал. Скорость расхода достигла порога в обоих окнах."
    : "Сигнал не сработал. Хотя бы в одном из двух окон скорость ниже порога.";
  const summary = tag("p", verdict, "note " + (trigger ? "attention" : ""));
  const bins = tag("ol", undefined, "slo-bins");
  bins.setAttribute("aria-label", "Число плохих попыток в последовательных пятиминутках");
  errors.forEach((count, i) => {
    const item = tag("li"), column = tag("div", undefined, "column"), line = tag("i");
    line.style.height = 100 * count / 150 + "%";
    column.append(line);
    item.setAttribute("aria-label", "Минуты " + (i * 5) + "–" + (i * 5 + 5) + " · " + count + " плохих из " + attempts);
    item.append(tag("span", String(count)), column, tag("small", String(i * 5 + 5)));
    bins.append(item);
  });
  const rateLabel = rate => attempts ? fmt.format(rate) + "×" : "нет данных";
  const details = tag("details"), caption = tag("summary", "Откуда взялись числа?");
  details.append(caption,
    tag("p", "За первые 29 суток и 23 часа было 940 000 подходящих попыток, из них 750 плохих. Прибавляем попытки последнего часа. Хороший ответ подтверждает бронь или сообщает о занятом месте за 500 мс или быстрее. Сбой, тайм-аут или опоздание ответа расходуют бюджет."),
    tag("p", "За 30 суток допускается целая часть от числа попыток × " + fmt.format(allowedBasisPoints / 100) +
      "%. Чтобы получить скорость расхода, раздели долю плохих попыток в окне на допустимую долю для цели. При скорости 1× бюджет тратится в допустимом темпе."),
  );
  const source = tag("a", "Как Google SRE связывает бюджет ошибок и оповещения");
  source.href = "https://sre.google/workbook/alerting-on-slos/";
  source.target = "_blank";
  source.rel = "noopener noreferrer";
  details.append(source);
  container.replaceChildren(title, summary, numbers, tag("h3", "Плохие попытки за каждые пять минут"),
    tag("p", "Нижняя шкала показывает минуты от начала часа. В каждой пятиминутке " + fmt.format(attempts) + " подходящих попыток."), bins,
    tag("h3", "Проверка двух окон"),
    tag("p", "За час — " + rateLabel(hourRate) + ". За последние 5 минут — " + rateLabel(shortRate) + ". В учебном правиле оба окна должны достичь порога 14,4×."),
    details);
}
