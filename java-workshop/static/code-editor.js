"use strict";

// Native text insertion keeps keyboard edits in the textarea's undo history.
function replaceCodeRange(editor, from, to, text) {
  if (editor.maxLength >= 0 && editor.value.length - (to - from) + text.length > editor.maxLength) return false;
  if (from === to && !text) return false;
  editor.setSelectionRange(from, to);
  if (document.execCommand?.(text ? "insertText" : "delete", false, text)) return true;
  editor.setRangeText(text, from, to, "end");
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}

function indentCodeLines(editor, width, outdent) {
  const { value, selectionStart: start, selectionEnd: end, selectionDirection } = editor;
  const first = value.slice(0, start).lastIndexOf("\n") + 1;
  const unit = " ".repeat(width);
  if (!outdent && start === end) {
    const prefix = value.slice(first, start);
    let column = 0;
    for (const ch of prefix) column += ch === "\t" ? width - column % width : 1;
    const indent = prefix.startsWith("\t") ? "\t" : " ".repeat(width - column % width);
    replaceCodeRange(editor, start, end, indent);
    return;
  }

  // A selection ending at column zero belongs to the preceding line.
  const edge = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nextBreak = value.indexOf("\n", edge);
  const last = nextBreak === -1 ? value.length : nextBreak;
  const lines = value.slice(first, last).split("\n");
  let offset = first, newStart = start, newEnd = end;
  const result = lines.map(line => {
    const remove = outdent ? (line.startsWith("\t") ? 1 : Math.min(width, line.match(/^ */)[0].length)) : 0;
    const add = outdent ? "" : (line.startsWith("\t") ? "\t" : unit);
    // Map both boundaries through each prefix edit, including backward selections.
    if (offset <= start) newStart += add.length - Math.min(remove, start - offset);
    if (offset <= end) newEnd += add.length - Math.min(remove, end - offset);
    offset += line.length + 1;
    return add + line.slice(remove);
  }).join("\n");
  if (result !== value.slice(first, last) && replaceCodeRange(editor, first, last, result)) {
    editor.setSelectionRange(newStart, newEnd, selectionDirection);
  }
}

const codeBrackets = new Map([["{", "}"], ["[", "]"], ["(", ")"]]);

function startsUnclosedBlock(value, opening, base, width) {
  // Scan whole tokens so braces in a multiline comment or a Java text block don't count.
  const tokens = /"""[\s\S]*?(?:"""|$)|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|[{}]/g;
  const columns = indent => {
    let column = 0;
    for (const ch of indent) column += ch === "\t" ? width - column % width : 1;
    return column;
  };
  let depth = 0;
  for (const { 0: token, index } of value.matchAll(tokens)) {
    if (index < opening) {
      if (index + token.length > opening) return false;
      continue;
    }
    if (token === "{") depth++;
    if (token === "}") depth--;
    if (token !== "}" || depth !== 0) continue;
    const prefix = value.slice(value.lastIndexOf("\n", index) + 1, index);
    // A less-indented closing line can be the end of an enclosing method or class.
    return /^[\t ]*$/.test(prefix) && columns(prefix) < columns(base);
  }
  return true;
}

function insertCodeNewline(editor, width, kind) {
  const { value, selectionStart: start, selectionEnd: end } = editor;
  const before = value.slice(0, start);
  const line = before.slice(before.lastIndexOf("\n") + 1);
  const base = line.match(/^[\t ]*/)[0];
  // Quotes may contain brackets or comment markers. Ignore a trailing line comment.
  const literalsAndComments = kind === "sql"
    ? /"(?:[^"]|"")*"?|'(?:[^']|'')*'?|--.*|\/\*.*?(?:\*\/|$)/g
    : kind === "python"
    ? /"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|#.*/g
    : /"(?:\\.|[^"\\])*"?|'(?:\\.|[^'\\])*'?|\/\/.*|\/\*.*?(?:\*\/|$)/g;
  const code = line.replace(literalsAndComments, token => (/^["']/.test(token) ? "_" : " ").repeat(token.length)).trimEnd();
  const opening = start - line.length + code.length - 1;
  const close = codeBrackets.get(code.at(-1));
  const indent = (close || (kind === "python" && code.endsWith(":"))) ? base + (base.startsWith("\t") ? "\t" : " ".repeat(width)) : base;
  const rightSpace = value.slice(end).match(/^[\t ]*/)[0].length;
  const after = end + rightSpace;
  const paired = close && value[after] === close;
  const addBrace = close === "}" && kind !== "sql" && kind !== "python" && !paired &&
    (after === value.length || value[after] === "\n") &&
    startsUnclosedBlock(before + value.slice(end), opening, base, width);
  const firstLine = "\n" + indent;
  const inserted = paired || addBrace ? firstLine + "\n" + base + (addBrace ? "}" : "") : firstLine;
  if (replaceCodeRange(editor, start, paired || addBrace ? after : end, inserted) && (paired || addBrace)) {
    editor.setSelectionRange(start + firstLine.length, start + firstLine.length);
  }
}

function bindEditorWindow(editor) {
  const panel = editor.closest(".editor");
  const slot = panel.parentElement;
  const toggle = panel.querySelector(".editor-window");
  const label = toggle.querySelector("span");

  function setExpanded(expanded) {
    const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = editor;
    if (expanded) {
      slot.style.minHeight = panel.offsetHeight + "px";
      // The docked editor is an open, non-modal dialog. Open it in the top layer.
      panel.removeAttribute("open");
      panel.showModal();
    } else {
      panel.close();
      panel.setAttribute("open", "");
      slot.style.minHeight = "";
    }
    label.textContent = expanded ? "Свернуть" : "Развернуть";
    (expanded ? editor : toggle).focus({ preventScroll: true });
    editor.setSelectionRange(selectionStart, selectionEnd, selectionDirection);
    editor.scrollTop = scrollTop;
    editor.scrollLeft = scrollLeft;
  }

  toggle.addEventListener("click", () => setExpanded(!panel.matches(":modal")));
  panel.addEventListener("cancel", event => {
    event.preventDefault();
    setExpanded(false);
  });
}

function bindCodeKeys(editor, kind, checkSolution) {
  const width = kind === "openapi" ? 2 : 4;
  editor.style.tabSize = width;
  const completion = editor.closest(".edit-grid") && bindEditorCompletion(editor, kind);
  if (editor.closest(".editor-slot")) bindEditorWindow(editor);
  let leaveOnTab = false;
  editor.addEventListener("blur", () => { leaveOnTab = false; });
  editor.addEventListener("keydown", event => {
    if (editor.readOnly || event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      if (completion && completion.dismiss()) event.preventDefault();
      leaveOnTab = true;
      return;
    }
    if (event.key === "Shift") return;
    const leave = leaveOnTab;
    leaveOnTab = false;
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      checkSolution();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Tab" && !leave) {
      event.preventDefault();
      if (event.shiftKey || !completion || !completion.accept()) indentCodeLines(editor, width, event.shiftKey);
    } else if (event.key === "Enter") {
      event.preventDefault();
      insertCodeNewline(editor, width, kind);
    }
  });
  // Software keyboards may request a line break without sending a keydown.
  editor.addEventListener("beforeinput", event => {
    if (editor.readOnly || !event.cancelable || event.isComposing || !["insertLineBreak", "insertParagraph"].includes(event.inputType)) return;
    event.preventDefault();
    insertCodeNewline(editor, width, kind);
  });
}

function bindSourceEditor(editor, source, kind, onChange, onRun) {
  editor.value = source;
  const lines = editor.closest(".edit-grid").querySelector(".line-nums");
  function sync() {
    lines.textContent = Array.from({length: editor.value.split("\n").length}, (_, i) => i + 1).join("\n");
    lines.scrollTop = editor.scrollTop;
  }
  sync();
  editor.addEventListener("input", () => { sync(); onChange(editor.value); });
  editor.addEventListener("scroll", () => { lines.scrollTop = editor.scrollTop; });
  bindCodeKeys(editor, kind, onRun);
  return sync;
}
