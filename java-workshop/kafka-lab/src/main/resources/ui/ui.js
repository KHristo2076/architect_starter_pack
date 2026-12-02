"use strict";
const el = id => document.getElementById(id);
const buttons = [...document.querySelectorAll("button[data-act]")];
let partitions = [];
function recovery() {
  const part = partitions[Number(el("partition").value)];
  el("recover").hidden = !part || part.next >= part.start;
}
el("partition").onchange = recovery;
function draw(state) {
  for (const id of ["sales","pending","processed"]) el(id).textContent = state.ledger[id];
  el("total").textContent = new Intl.NumberFormat("ru-RU",{style:"currency",currency:"RUB"}).format(state.ledger.total / 100);
  el("parts").replaceChildren();
  partitions = state.partitions;
  for (const p of partitions) {
    const card = document.createElement("article");
    const name = document.createElement("b");
    name.textContent = "Партиция " + p.partition;
    card.append(name);
    for (const line of ["Начало · " + p.start, "Конец · " + p.end, "Checkpoint · " + (p.committed ?? "ещё нет"), "Lag · " + p.lag]) {
      const row = document.createElement("span");
      row.textContent = line;
      card.append(row);
    }
    card.className = p.lag > 0 ? "waiting" : "";
    el("parts").append(card);
  }
  el("dlq").textContent = "Следующий offset в карантине: " + state.dlqEnd;
  recovery();
}
async function run(action) {
  if ((action === "sale" || action === "future") && !el("order").reportValidity()) return;
  buttons.forEach(b => b.disabled = true);
  el("message").textContent = "Выполняется шаг…";
  try {
    const response = action === "state" ? await fetch("/api/state") : await fetch("/api/"+action,{
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({
        order:el("order").value, partition:Number(el("partition").value), offset:Number(el("offset").value)})});
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    if (data.result && action.startsWith("publish") && Number.isInteger(data.result.details.partition)) {
      el("partition").value = data.result.details.partition;
      el("offset").value = data.result.details.offset;
    }
    draw(data.state || data);
    el("message").textContent = data.result?.message || "Позиции загружены.";
    el("result").textContent = data.result ? JSON.stringify(data.result.details,null,2) : "";
  } catch (error) {
    el("result").textContent = "";
    el("message").textContent = error.message;
  } finally { buttons.forEach(b => b.disabled = false); }
}
buttons.forEach(b => b.onclick = () => run(b.dataset.act));
run("state");
