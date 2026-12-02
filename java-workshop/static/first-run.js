(() => {
  const stages = [
    {
      note: "В Main.java записаны две команды печати.",
      action: "Скомпилировать",
      stage: "source",
      output: ""
    },
    {
      note: "javac создал Main.class с байткодом программы.",
      action: "Запустить JVM",
      stage: "compiled",
      output: ""
    },
    {
      note: "JVM начала выполнять main. Первая команда напечатала «Зал открыт».",
      action: "Следующая строка",
      stage: "jvm",
      line: 3,
      output: "Зал открыт"
    },
    {
      note: "Вторая команда напечатала «Ряд 7». Программа завершилась.",
      action: "Повторить разбор",
      stage: "jvm",
      line: 4,
      output: "Зал открыт\nРяд 7"
    }
  ];

  window.mountFirstRun = function mountFirstRun(root) {
    if (!root || root.querySelector(".first-run")) return;

    root.insertAdjacentHTML("beforeend", `
      <figure class="first-run">
        <figcaption class="fr-title">Пошаговый разбор примера</figcaption>
        <div class="fr-files" aria-label="Этапы запуска программы">
          <span data-fr-stage="source">Main.java</span>
          <span aria-hidden="true">→</span>
          <span data-fr-stage="compiled">Main.class</span>
          <span aria-hidden="true">→</span>
          <span data-fr-stage="jvm">JVM</span>
        </div>
        <div class="fr-workbench">
          <div class="fr-pane">
            <div class="fr-pane-title">Исходный код</div>
            <pre class="fr-source" aria-label="Исходный код Main.java"><code><span>public class Main {</span>
<span>  public static void main(String[] args) {</span>
<span data-fr-line="3">    System.out.println(<b>"Зал открыт"</b>);</span>
<span data-fr-line="4">    System.out.println(<b>"Ряд 7"</b>);</span>
<span>  }</span>
<span>}</span></code></pre>
          </div>
          <div class="fr-pane fr-terminal">
            <div class="fr-pane-title">Консоль</div>
            <pre class="fr-output" aria-label="Вывод программы"></pre>
          </div>
        </div>
        <div class="fr-controls">
          <span class="fr-note" role="status" aria-live="polite" aria-atomic="true"></span>
          <button class="fr-next" type="button"></button>
        </div>
      </figure>
    `);

    const example = root.querySelector(".first-run");
    const note = example.querySelector(".fr-note");
    const button = example.querySelector(".fr-next");
    const output = example.querySelector(".fr-output");
    const steps = example.querySelectorAll("[data-fr-stage]");
    const lines = example.querySelectorAll("[data-fr-line]");
    let index = 0;

    function render() {
      const current = stages[index];
      note.textContent = current.note;
      button.textContent = current.action;
      output.textContent = current.output;
      output.classList.toggle("fr-empty", !current.output);
      for (const step of steps) {
        const isCurrent = step.dataset.frStage === current.stage;
        if (isCurrent) step.setAttribute("aria-current", "step");
        else step.removeAttribute("aria-current");
      }
      for (const line of lines) {
        line.classList.toggle("fr-line-active", Number(line.dataset.frLine) === current.line);
      }
    }

    button.addEventListener("click", () => {
      index = (index + 1) % stages.length;
      render();
    });
    render();
  };
})();
