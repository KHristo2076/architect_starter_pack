"use strict";
const el = id => document.getElementById(id);
let session, opened;
async function refreshSession() {
  const response = await fetch("/session", {cache:"no-store"});
  if (!response.ok) throw Error("Сессия недоступна");
  session = await response.json();
  el("who").textContent = session.user ? "Сейчас в кассе: " + session.user : "Гость";
}
function keepCard(card) {
  opened = card;
  el("version").textContent = card ? "Открыта бронь № " + card.id + ", версия " + card.version : "";
  if (card) { el("label").value = card.label; el("bookingId").value = card.id; }
}
async function request(path, method="GET", body, form=false) {
  const headers = {};
  if(method !== "GET") headers[session.header] = session.token;
  if(body && !form) headers["Content-Type"]="application/json";
  const response = await fetch(path,{method,headers,body:form?body:JSON.stringify(body)});
  const raw = await response.text();
  let payload;
  try { payload = JSON.parse(raw); } catch { payload = raw; }
  el("result").textContent = method+" "+path+" → "+response.status+"\n"+(raw ? JSON.stringify(payload,null,2) : "");
  return {ok:response.ok,payload};
}
async function action(work) {
  const controls = [...document.querySelectorAll("button,input")];
  controls.forEach(b=>b.disabled=true);
  try { await refreshSession(); await work(); }
  catch(e) { el("result").textContent = "Не удалось выполнить операцию. "+e.message; }
  finally {controls.forEach(b=>b.disabled=false);el("edit").disabled=!opened;}
}
for (const b of document.querySelectorAll("[data-login]")) b.onclick=()=>action(async()=>{
  keepCard(null);
  if(session.user) {await request("/logout","POST");await refreshSession();}
  const user=b.dataset.login;
  await request("/login","POST",new URLSearchParams({username:user,password:"ticketflow"}),true);
  await refreshSession();
});
el("logout").onclick=()=>action(async()=>{ await request("/logout","POST");keepCard(null);await refreshSession(); });
el("list").onclick=()=>action(()=>request("/bookings"));
el("bookingId").oninput=()=>{keepCard(null);el("edit").disabled=true;};
el("read").onclick=()=>action(async()=>{const r=await request("/bookings/"+Number(el("bookingId").value));keepCard(r.ok?r.payload:null);});
el("create").onclick=()=>action(async()=>{const r=await request("/bookings","POST",{label:el("label").value});if(r.ok)keepCard(r.payload);});
el("edit").onclick=()=>action(async()=>{const r=await request("/bookings/"+opened.id,"PUT",{label:el("label").value,version:opened.version});keepCard(r.ok?r.payload:null);});
action(async()=>{});
