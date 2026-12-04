"use strict";

const editorJavaTokens = /"""[\s\S]*?(?:"""|$)|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[$_\p{ID_Start}][$\p{ID_Continue}]*/gu;
const editorSqlTokens = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*'?|"(?:""|[^"])*"?|[$_\p{ID_Start}][$\p{ID_Continue}]*/gu;
const editorJsonTokens = /"(?:\\.|[^"\\\n])*"?|[\[\]{}]/g;
const editorJavaKeywords = new Set(
  ("abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally float for " +
   "goto if implements import instanceof int interface long native new package private protected public return short static strictfp " +
   "super switch synchronized this throw throws transient try void volatile while true false null var record sealed permits yield").split(" ")
);
const editorSqlKeywords = new Set(
  ("all alter and as asc between by case cast create cross current_date current_timestamp delete desc distinct else end exists " +
   "false fetch filter first from full group having in inner insert into is join last left like limit not null nulls offset on or " +
   "order outer over partition returning right rows select set table then true union update values when where window with").split(" ")
);

function findEditorCompletion(code, caret, kind) {
  const prefix = code.slice(0, caret).match(/(?<![$\p{ID_Continue}])[$_\p{ID_Start}][$\p{ID_Continue}]*$/u)?.[0];
  if (!prefix || /^[$\p{ID_Continue}]/u.test(code.slice(caret))) return "";
  const json = kind === "openapi";
  const java = kind === "java" || kind === "junit";
  const tokens = json ? editorJsonTokens : java ? editorJavaTokens : editorSqlTokens;
  const search = kind === "sql" ? prefix.toLowerCase() : prefix;
  if ((java && editorJavaKeywords.has(prefix)) || (kind === "sql" && editorSqlKeywords.has(search))) return "";
  const containers = [];
  let inIdentifier = false;
  let best = "";
  let bestPriority = Infinity;
  let bestDistance = Infinity;

  for (const token of code.matchAll(tokens)) {
    let name = token[0];
    const start = token.index, end = start + name.length;
    if (json && name[0] !== '"') {
      if (name === "{" || name === "[") containers.push(name);
      else containers.pop();
      continue;
    }
    if (start < caret && caret <= end) {
      // JSON names are completed between the quotes of an object key.
      inIdentifier = json
        ? containers.at(-1) === "{" && code.slice(start + 1, caret) === prefix && /[{,]\s*$/u.test(code.slice(0, start))
        : name === prefix;
      continue;
    }
    if (json) {
      if (!name.endsWith('"') || !/^\s*:/u.test(code.slice(end))) continue;
      name = name.slice(1, -1);
      if (!/^[$_\p{ID_Start}][$\p{ID_Continue}-]*$/u.test(name)) continue;
    } else if (!/^[$_\p{ID_Start}]/u.test(name) || (java && editorJavaKeywords.has(name))) {
      continue;
    }
    const normalized = kind === "sql" ? name.toLowerCase() : name;
    if (name.length <= prefix.length || !normalized.startsWith(search) || (kind === "sql" && editorSqlKeywords.has(normalized))) continue;

    // A declared Java name gets priority over an incidental method or type name.
    const declared = java && /(?:\b(?:boolean|byte|char|double|float|int|long|short|var)|\b\p{Lu}[$\p{ID_Continue}]*|>)(?:\s*\[\s*\])*\s+$/u.test(code.slice(Math.max(0, start - 128), start))
      && !/^\s*\(/u.test(code.slice(end));
    const priority = declared ? 0 : 1;
    const distance = Math.abs(caret - start);
    if (priority < bestPriority || (priority === bestPriority && distance < bestDistance)) {
      best = name;
      bestPriority = priority;
      bestDistance = distance;
    }
  }
  return inIdentifier ? best.slice(prefix.length) : "";
}

function bindEditorCompletion(editor, kind) {
  const layer = document.createElement("div");
  layer.className = "editor-completion-layer";
  layer.hidden = true;
  layer.setAttribute("aria-hidden", "true");
  const preview = document.createElement("pre");
  preview.className = "code-editor editor-completion-preview";
  const before = document.createTextNode(""), after = document.createTextNode("");
  const ghost = document.createElement("span");
  ghost.className = "editor-completion-suffix";
  preview.append(before, ghost, after);
  layer.append(preview);
  editor.after(layer);

  let anchor = -1;
  let suffix = "";
  function dismiss() {
    const visible = Boolean(suffix);
    suffix = "";
    anchor = -1;
    editor.classList.remove("has-completion");
    layer.hidden = true;
    return visible;
  }
  function alignScroll() {
    if (suffix) preview.style.transform = `translate(${-editor.scrollLeft}px, ${-editor.scrollTop}px)`;
  }
  function checkSelection() {
    if (suffix && (editor.selectionStart !== anchor || editor.selectionEnd !== anchor)) dismiss();
  }
  editor.addEventListener("input", (event) => {
    dismiss();
    if (document.activeElement !== editor || event.isComposing || event.inputType !== "insertText" ||
        !event.data || !/[$\p{ID_Continue}]$/u.test(event.data) || editor.selectionStart !== editor.selectionEnd) return;
    const caret = editor.selectionStart;
    const suggestion = findEditorCompletion(editor.value, caret, kind);
    if (!suggestion || (editor.maxLength >= 0 && editor.value.length + suggestion.length > editor.maxLength)) return;
    anchor = caret;
    suffix = suggestion;
    before.data = editor.value.slice(0, caret);
    ghost.textContent = suffix;
    after.data = editor.value.slice(caret);
    preview.style.tabSize = getComputedStyle(editor).tabSize;
    editor.classList.add("has-completion");
    layer.hidden = false;
    alignScroll();
  });
  editor.addEventListener("scroll", alignScroll);
  editor.addEventListener("selectionchange", checkSelection);
  editor.addEventListener("keyup", checkSelection);
  editor.addEventListener("select", checkSelection);
  editor.addEventListener("pointerdown", dismiss);
  editor.addEventListener("compositionstart", dismiss);
  editor.addEventListener("blur", dismiss);
  return {
    dismiss,
    accept() {
      checkSelection();
      if (!suffix) return false;
      const text = suffix, at = anchor;
      dismiss();
      const inserted = replaceCodeRange(editor, at, at, text);
      dismiss();
      return inserted;
    },
  };
}
