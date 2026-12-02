"use strict";

function capNode(tag, text, cls) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}
function capTable(caption, headers, rows) {
  const wrap = capNode("div", undefined, "table-wrap");
  const table = capNode("table"), row = table.createTHead().insertRow();
  table.createCaption().textContent = caption;
  for (const column of headers) {
    const header = capNode("th", column);
    header.scope = "col";
    row.append(header);
  }
  const body = table.createTBody();
  for (const values of rows) {
    const tr = body.insertRow();
    values.forEach(value => { tr.insertCell().textContent = value; });
  }
  wrap.append(table);
  return wrap;
}
function capFacts(pairs) {
  const dl = capNode("dl", undefined, "facts");
  for (const [label, value] of pairs) {
    const group = capNode("div");
    group.append(capNode("dt", label), capNode("dd", value));
    dl.append(group);
  }
  return dl;
}
function capDetails(title, ...children) {
  const details = capNode("details");
  details.append(capNode("summary", title), ...children);
  return details;
}
async function capRequest(path, data) {
  const options = data === undefined ? {} : {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)};
  let response, result;
  try {
    response = await fetch(path, options);
    result = await response.json();
  } catch {
    throw new Error("Проверь соединение с локальным стендом и повтори запрос.");
  }
  if (!response.ok) {
    const error = new Error(result.error || "Запрос не завершился.");
    error.status = response.status;
    throw error;
  }
  return result;
}
