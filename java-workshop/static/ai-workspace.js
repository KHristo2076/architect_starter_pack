"use strict";

const pythonWorkspaceModes = {
  notebook: { title: "Ноутбук Python", module: "m11", label: "К модулю «Jupyter, данные и NumPy»" },
  terminal: { title: "Учебный терминал", module: "m10", label: "К модулю «Linux, терминал и удалённые эксперименты»" },
};

function workspaceStorage(name, value) {
  const key = "byteclass-python-workspace-" + name;
  try {
    if (value !== undefined) {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    }
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return value === undefined ? null : false;
  }
}

function pythonWorkspace(mode, origin, lessonTab, exitPath) {
  const config = pythonWorkspaceModes[mode];
  const suffix = origin ? `/${encodeURIComponent(origin.id)}/${lessonTab}` : "";
  const tabs = Object.entries(pythonWorkspaceModes).map(([id, view]) =>
    `<a class="study-tab ${id === mode ? "active" : ""}" ${id === mode ? 'aria-current="page"' : ""} href="#ai-lab/${id}${suffix}">${icon(id === "notebook" ? "code" : "terminal")}${view.title}</a>`).join("");
  return `<nav class="workspace-back" aria-label="Выход из лаборатории">
    <a class="btn primary" href="${exitPath}">${origin ? "Вернуться к уроку" : "Вернуться к курсу"}</a>
    ${origin ? '<a class="text-link" href="#ai-course/ai-python-tooling">К программе курса</a>' : ""}
    <a class="text-link" href="#ai-course/ai-python-tooling/${config.module}">${config.label}</a></nav>
    ${heading(config.title)}
    <nav class="study-tabs" aria-label="Лаборатория Python">${tabs}</nav>
    <section id="python-workspace" class="python-workspace"></section>`;
}

function workspaceButton(label, style = "secondary") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn " + style;
  button.textContent = label;
  return button;
}

function mountPythonNotebook(panel) {
  const initial = [
    "import numpy as np\n\n# Строка массива — один запуск. Столбцы — задержка и токены.\nruns = np.array([[100, 10], [200, 30]])",
    "# Среднее отдельно для каждого столбца.\nruns.mean(axis=0).tolist()",
  ];
  const saved = workspaceStorage("notebook");
  const cells = (Array.isArray(saved) && saved.length && saved.every(value => typeof value === "string") ? saved : initial)
    .map(code => ({ code, result: null }));
  let running = false;
  let views = [];
  panel.innerHTML = `<p class="workspace-note">Изменяй код и запускай ячейки по кнопке или Shift+Enter.
    При запуске Python выполняет ячейки сверху до выбранной. Переменные из предыдущих ячеек доступны в выбранной.
    Код сохраняется в этом браузере. Файлы events.csv и events.jsonl доступны при запуске.</p>
    <div class="notebook-cells"></div><div class="lesson-actions notebook-actions"></div>
    <p class="workspace-status" role="status"></p>`;
  const list = panel.querySelector(".notebook-cells");
  const status = panel.querySelector(".workspace-status");
  const add = workspaceButton("Добавить ячейку");
  const clear = workspaceButton("Очистить вывод");
  panel.querySelector(".notebook-actions").append(add, clear);

  function save() {
    status.textContent = workspaceStorage("notebook", cells.map(cell => cell.code))
      ? "Код сохранён в браузере." : "Браузер не смог сохранить черновик.";
  }

  function showResult(view, result) {
    view.output.hidden = !result;
    view.output.classList.toggle("workspace-run-error", result?.ok === false);
    view.output.textContent = result ? [result.stdout.trimEnd(), result.stderr.trimEnd()].filter(Boolean).join("\n") || result.detail : "";
  }

  function updateControls() {
    add.disabled = running || cells.length >= 20;
    clear.disabled = running || !cells.some(cell => cell.result);
    for (const view of views) {
      view.run.disabled = running;
      view.remove.disabled = running || cells.length === 1;
      view.editor.readOnly = running;
    }
  }

  async function runCell(index, advance = false) {
    if (running) return;
    running = true;
    updateControls();
    status.textContent = `Выполняю до ячейки ${index + 1}…`;
    try {
      const result = await api("/api/ai/workspace", "POST", {
        mode: "notebook",
        cells: cells.slice(0, index + 1).map(cell => cell.code),
      });
      cells[index].result = result;
      showResult(views[index], result);
      status.textContent = result.ok ? `Ячейка ${index + 1} выполнена.` : result.detail;
      if (advance && result.ok) views[index + 1]?.editor.focus();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      running = false;
      updateControls();
    }
  }

  function renderCells() {
    views = cells.map((cell, index) => {
      const block = document.createElement("article");
      block.className = "notebook-cell";
      const toolbar = document.createElement("div");
      toolbar.className = "notebook-cell-toolbar";
      const label = document.createElement("label");
      label.htmlFor = "py-cell-" + index;
      label.textContent = `Ячейка ${index + 1}`;
      const run = workspaceButton("Выполнить", "primary");
      run.addEventListener("click", () => runCell(index));
      const remove = workspaceButton("Удалить");
      remove.setAttribute("aria-label", `Удалить ячейку ${index + 1}`);
      remove.addEventListener("click", () => {
        cells.splice(index, 1);
        for (const affected of cells.slice(index)) affected.result = null;
        renderCells();
        views[Math.min(index, views.length - 1)].editor.focus();
        save();
      });
      toolbar.append(label, run, remove);
      const editor = document.createElement("textarea");
      editor.id = label.htmlFor;
      editor.className = "workspace-editor";
      editor.rows = Math.min(12, Math.max(4, cell.code.split("\n").length + 1));
      editor.maxLength = 48000;
      editor.spellcheck = false;
      editor.autocapitalize = "off";
      editor.value = cell.code;
      const output = document.createElement("pre");
      output.className = "workspace-output";
      output.setAttribute("aria-label", `Вывод ячейки ${index + 1}`);
      const view = { block, run, remove, editor, output };
      showResult(view, cell.result);
      editor.addEventListener("input", () => {
        cell.code = editor.value;
        for (let affected = index; affected < cells.length; affected++) {
          cells[affected].result = null;
          showResult(views[affected], null);
        }
        save();
        updateControls();
      });
      editor.addEventListener("keydown", event => {
        if (event.key === "Enter" && event.shiftKey && !event.isComposing) {
          event.preventDefault();
          runCell(index, true);
        }
      });
      bindCodeKeys(editor, "python", () => runCell(index));
      block.append(toolbar, editor, output);
      return view;
    });
    list.replaceChildren(...views.map(view => view.block));
    updateControls();
  }

  add.addEventListener("click", () => {
    cells.push({ code: "", result: null });
    renderCells();
    views.at(-1).editor.focus();
    save();
  });
  clear.addEventListener("click", () => {
    for (let index = 0; index < cells.length; index++) {
      cells[index].result = null;
      showResult(views[index], null);
    }
    updateControls();
    status.textContent = "Вывод очищен.";
  });
  renderCells();
}

const workspaceCommandHelp = [
  "pwd                  текущая папка",
  "ls [папка]           показать содержимое",
  "cd [папка]           сменить папку, cd возвращает в /workspace",
  "mkdir папка          создать папку",
  "touch файл           создать пустой файл",
  "cat файл             показать файл",
  "edit файл            открыть редактор файла",
  "echo текст > файл    записать строку, >> дописывает в конец",
  "python файл.py [аргументы]   выполнить Python",
  "python --version     версия интерпретатора",
  "clear                очистить экран",
  "exit                 вернуться к уроку или курсу",
  "help                 список команд",
].join("\n");

function parseWorkspaceCommand(line) {
  // Spaces and redirections separate arguments except inside quotes.
  const values = [];
  const tokens = /"([^"]*)"|'([^']*)'|(>>?)|([^\s"'<>]+)/gy;
  let offset = 0;
  while (offset < line.length) {
    if (/\s/.test(line[offset])) {
      offset++;
      continue;
    }
    tokens.lastIndex = offset;
    const token = tokens.exec(line);
    if (!token) throw new Error("Проверь кавычки и синтаксис. Набери help для списка команд.");
    values.push({ text: token[1] ?? token[2] ?? token[3] ?? token[4], redirect: Boolean(token[3]) });
    offset = tokens.lastIndex;
  }
  return values;
}

function mountPythonTerminal(panel, exitPath) {
  const initial = {
    files: { "hello.py": 'from pathlib import Path\n\nprint("Привет из Python")\nprint(Path("sample.txt").read_text().strip())\n', "sample.txt": "Учебный файл\n" },
    dirs: [""], cwd: "",
  };
  const state = workspaceStorage("terminal") || initial;
  const files = new Map(Object.entries(state.files));
  const dirs = new Set(state.dirs);
  let cwd = state.cwd;
  const history = [];
  let historyIndex = 0;

  panel.innerHTML = `<p class="workspace-note">Команды работают в учебной папке /workspace. Python исполняется в контейнере.
    Файлы, созданные командами терминала и редактором, сохраняются в браузере.
    Python получает их копию на время запуска. Попробуй <code>ls</code>, затем <code>python hello.py</code>.</p>
    <div class="workspace-terminal">
      <div class="terminal-log" role="log" aria-label="Вывод терминала" tabindex="0"></div>
      <form class="terminal-form">
        <label for="terminal-command" class="sr-only">Команда терминала</label>
        <code id="terminal-prompt" aria-hidden="true"></code>
        <input id="terminal-command" type="text" spellcheck="false" autocapitalize="off" maxlength="512" autocomplete="off">
        <button class="btn secondary" type="submit">Выполнить</button>
      </form>
    </div>
    <details class="terminal-input"><summary>Данные для input() в Python</summary>
      <textarea class="workspace-editor" aria-label="Стандартный ввод Python" rows="3" maxlength="16000" spellcheck="false"></textarea>
    </details>
    <section class="terminal-file" hidden></section>`;
  const log = panel.querySelector(".terminal-log");
  const form = panel.querySelector(".terminal-form");
  const command = panel.querySelector("#terminal-command");
  const prompt = panel.querySelector("#terminal-prompt");
  const submit = form.querySelector("button");
  const filePanel = panel.querySelector(".terminal-file");
  const stdin = panel.querySelector(".terminal-input textarea");

  const absolute = () => "/workspace" + (cwd ? "/" + cwd : "");
  const parent = path => path.split("/").slice(0, -1).join("/");
  const name = path => path.split("/").at(-1);

  function resolve(path) {
    let parts = cwd ? cwd.split("/") : [];
    if (path === "/workspace" || path.startsWith("/workspace/")) {
      parts = [];
      path = path.slice("/workspace".length);
    } else if (path.startsWith("/")) {
      throw new Error("В терминале доступны пути внутри /workspace.");
    }
    for (const part of path.split("/")) {
      if (!part || part === ".") continue;
      if (part === "..") {
        parts.pop();
      } else {
        if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(part)) throw new Error("Используй латиницу, цифры, дефис, точку и подчёркивание в именах.");
        parts.push(part);
      }
    }
    const result = parts.join("/");
    if (result.length > 180) throw new Error("Путь длиннее 180 символов.");
    return result;
  }

  function print(value, cls = "") {
    const line = document.createElement("pre");
    line.className = cls;
    line.textContent = value;
    log.append(line);
    if (log.childElementCount > 150) log.firstElementChild.remove();
    log.scrollTop = log.scrollHeight;
  }

  function persist() {
    prompt.textContent = absolute() + " $";
    if (!workspaceStorage("terminal", { files: Object.fromEntries(files), dirs: [...dirs], cwd })) {
      print("Браузер не смог сохранить учебную папку.", "terminal-error");
    }
  }

  function writeFile(path, data) {
    if (!dirs.has(parent(path))) throw new Error("Родительской папки нет. Создай её через mkdir.");
    if (dirs.has(path)) throw new Error("По этому пути находится папка.");
    if (!files.has(path) && files.size >= 30) throw new Error("В учебной папке поддерживается до 30 файлов.");
    const size = [...files.values()].reduce((total, value) => total + value.length, 0);
    if (size - (files.get(path)?.length || 0) + data.length > 48000) {
      throw new Error("Общий размер файлов превышает 48 000 символов.");
    }
    files.set(path, data);
    persist();
  }

  function requiredPath(args) {
    if (args.length !== 1) throw new Error("Укажи один путь.");
    return resolve(args[0]);
  }

  function openFile(path) {
    if (dirs.has(path)) throw new Error("Выбери файл, чтобы редактировать его.");
    if (!dirs.has(parent(path))) throw new Error("Родительской папки нет. Создай её через mkdir.");
    filePanel.innerHTML = '<label for="terminal-file-code"></label><textarea class="workspace-editor" id="terminal-file-code" rows="9" maxlength="48000" spellcheck="false"></textarea><div class="lesson-actions"></div><p class="workspace-status" role="status"></p>';
    filePanel.hidden = false;
    filePanel.querySelector("label").textContent = "Файл " + path;
    const editor = filePanel.querySelector("textarea");
    editor.value = files.get(path) || "";
    const save = workspaceButton("Сохранить файл", "primary");
    const cancel = workspaceButton("Закрыть редактор");
    const status = filePanel.querySelector("[role=status]");
    filePanel.querySelector(".lesson-actions").append(save, cancel);
    function closeFile() {
      filePanel.hidden = true;
      command.focus();
    }
    save.addEventListener("click", () => {
      try {
        writeFile(path, editor.value);
        print("Сохранён файл " + path);
        closeFile();
      } catch (error) {
        status.textContent = error.message;
      }
    });
    cancel.addEventListener("click", closeFile);
    if (path.endsWith(".py")) bindCodeKeys(editor, "python", () => save.click());
  }

  async function runPython(args) {
    if (args.length === 1 && args[0] === "--version") {
      const result = await api("/api/ai/workspace", "POST", {
        mode: "notebook", cells: ['import sys\nprint("Python", sys.version.split()[0])'],
      });
      print(result.stdout.trimEnd() || result.detail, result.ok ? "" : "terminal-error");
      return;
    }
    if (!args.length) throw new Error("Укажи файл .py, например python hello.py.");
    const [script, ...arguments_] = args;
    const path = resolve(script);
    if (!path.endsWith(".py") || !files.has(path)) throw new Error("Файл Python не найден: " + script);
    const result = await api("/api/ai/workspace", "POST", {
      mode: "terminal", files: Object.fromEntries(files), cwd, script: path, args: arguments_,
      stdin: stdin.value,
    });
    if (result.stdout) print(result.stdout.trimEnd());
    if (result.stderr) print(result.stderr.trimEnd(), "terminal-error");
    if (!result.ok) print(result.detail, "terminal-error");
    print("Код выхода: " + result.exitCode, "terminal-meta");
  }

  const commands = {
    help: () => print(workspaceCommandHelp),
    exit: () => { location.hash = exitPath; },
    pwd: () => print(absolute()),
    clear: () => log.replaceChildren(),
    ls: args => {
      const path = args.length ? requiredPath(args) : cwd;
      if (files.has(path)) {
        print(name(path));
        return;
      }
      if (!dirs.has(path)) throw new Error("Папка не найдена.");
      const sub = [...dirs].filter(dir => dir && parent(dir) === path).map(dir => name(dir) + "/");
      const listed = [...files.keys()].filter(file => parent(file) === path).map(name);
      if (sub.length || listed.length) print([...sub, ...listed].sort().join("\n"));
    },
    cd: args => {
      const path = args.length ? requiredPath(args) : "";
      if (!dirs.has(path)) throw new Error("Папка не найдена.");
      cwd = path;
      persist();
    },
    mkdir: args => {
      const path = requiredPath(args);
      if (dirs.has(path) || files.has(path)) throw new Error("Путь уже существует.");
      if (!dirs.has(parent(path))) throw new Error("Родительской папки нет.");
      if (dirs.size >= 30) throw new Error("Достигнут лимит учебных папок.");
      dirs.add(path);
      persist();
    },
    touch: args => {
      const path = requiredPath(args);
      writeFile(path, files.get(path) || "");
    },
    cat: args => {
      const path = requiredPath(args);
      if (!files.has(path)) throw new Error("Файл не найден.");
      print(files.get(path));
    },
    edit: args => openFile(requiredPath(args)),
    python: runPython,
    python3: runPython,
  };

  function echo(tokens) {
    const redirect = tokens.findIndex(token => token.redirect);
    if (redirect === -1) {
      print(tokens.map(token => token.text).join(" "));
      return;
    }
    if (redirect + 2 !== tokens.length || tokens[redirect + 1].redirect) throw new Error("Используй echo текст > файл.");
    const path = resolve(tokens[redirect + 1].text);
    const prefix = tokens[redirect].text === ">>" ? files.get(path) || "" : "";
    writeFile(path, prefix + tokens.slice(0, redirect).map(token => token.text).join(" ") + "\n");
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const line = command.value.trim();
    if (!line || submit.disabled) return;
    history.push(line);
    if (history.length > 50) history.shift();
    historyIndex = history.length;
    command.value = "";
    command.readOnly = true;
    submit.disabled = true;
    print(absolute() + " $ " + line, "terminal-echo");
    try {
      const [verb, ...tokens] = parseWorkspaceCommand(line);
      if (verb.text === "echo") {
        echo(tokens);
      } else if (!verb.redirect && Object.hasOwn(commands, verb.text) && !tokens.some(token => token.redirect)) {
        await commands[verb.text](tokens.map(token => token.text));
      } else {
        throw new Error("Команда недоступна. Набери help.");
      }
    } catch (error) {
      print(error.message, "terminal-error");
    } finally {
      command.readOnly = false;
      submit.disabled = false;
      (filePanel.hidden ? command : filePanel.querySelector("textarea")).focus();
    }
  });
  command.addEventListener("keydown", event => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const offset = event.key === "ArrowUp" ? -1 : 1;
    historyIndex = Math.max(0, Math.min(history.length, historyIndex + offset));
    command.value = history[historyIndex] || "";
  });
  prompt.textContent = absolute() + " $";
  print("Набери help для списка команд.", "terminal-meta");
}
