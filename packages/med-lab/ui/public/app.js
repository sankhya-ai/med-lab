const $ = (id) => document.getElementById(id);
const log = $("log"); const tools = new Map(); let cur = null;
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const text = (r) => (r?.content ?? []).map((c) => c.text ?? "").join("\n");
function add(cls, html) { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; log.append(d); log.scrollTop = log.scrollHeight; return d; }
const isMock = (t) => /"mock"\s*:\s*true|\[mock /i.test(t);
const looksPdb = (t) => /^(ATOM|HETATM)\s|^data_/m.test(t);

function showStructure(t) {
  const el = $("viewer");
  if (typeof $3Dmol === "undefined" && typeof window.$3Dmol === "undefined") { el.textContent = "3D viewer library did not load (needs internet). Raw structure is in the tool card."; return; }
  el.textContent = ""; const v = window.$3Dmol.createViewer(el, { backgroundColor: "white" });
  v.addModel(t, /^data_/m.test(t) ? "cif" : "pdb"); v.setStyle({}, { cartoon: { color: "spectrum" } }); v.zoomTo(); v.render();
}

function onEvent(e) {
  switch (e.type) {
    case "agent_start": $("status").textContent = "working"; break;
    case "agent_settled": $("status").textContent = "idle"; cur = null; loadRuns(); break;
    case "ui_agent_exit": $("status").textContent = "agent stopped"; break;
    case "message_start":
      if (e.message.role === "user") add("msg user", esc(typeof e.message.content === "string" ? e.message.content : text({ content: e.message.content })));
      if (e.message.role === "assistant") cur = add("msg assistant", "");
      break;
    case "message_update": {
      const u = e.assistantMessageEvent;
      if (u?.type === "text_delta") { cur ??= add("msg assistant", ""); cur.textContent += u.delta; log.scrollTop = log.scrollHeight; }
      break; }
    case "message_end":
      if (e.message.role === "assistant") {
        if (e.message.errorMessage) add("tool err", "Error: " + esc(e.message.errorMessage));
        const full = Array.isArray(e.message.content) ? e.message.content.filter((c) => c.type === "text").map((c) => c.text).join("") : "";
        if (cur && !cur.textContent.trim() && full) cur.textContent = full;
        if (cur && !cur.textContent.trim()) cur.remove();
        cur = null;
      }
      break;
    case "tool_execution_start": {
      const d = add("tool", `<details><summary><b>${esc(e.toolName)}</b> <i>running</i></summary><pre>${esc(JSON.stringify(e.args, null, 2))}</pre></details>`);
      tools.set(e.toolCallId, d); break; }
    case "tool_execution_end": {
      const d = tools.get(e.toolCallId); if (!d) break; const t = text(e.result); const mock = isMock(t);
      d.className = "tool" + (e.isError ? " err" : mock ? " mock" : "");
      d.querySelector("summary").innerHTML = `<b>${esc(e.toolName)}</b> ${e.isError ? "failed" : "done"}${mock ? '<span class="badge">MOCK, not a finding</span>' : ""} <i>${e.durationMs ?? ""}ms</i>`;
      d.querySelector("details").insertAdjacentHTML("beforeend", `<pre>${esc(t.slice(0, 20000))}</pre>`);
      if (looksPdb(t) && !mock) showStructure(t); break; }
  }
}

const es = new EventSource("/events");
es.onopen = () => ($("status").textContent = "idle");
es.onerror = () => ($("status").textContent = "disconnected");
es.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch {} };

$("form").onsubmit = async (ev) => { ev.preventDefault(); const message = $("input").value.trim(); if (!message) return; $("input").value = "";
  await fetch("/prompt", { method: "POST", body: JSON.stringify({ message }) }); };
$("input").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("form").requestSubmit(); } };
$("stop").onclick = () => fetch("/abort", { method: "POST" });

async function loadRuns() {
  const box = $("ledger");
  try {
    const r = await fetch("/api/runs"); if (!r.ok) throw new Error(r.status);
    const runs = await r.json(); if (!runs.length) { box.textContent = "No runs yet."; return; }
    box.innerHTML = runs.slice(0, 15).map((x) => {
      const mock = isMock(JSON.stringify(x.result));
      return `<div class="run"><b>${esc(x.model)}</b>${mock ? '<span class="badge">MOCK</span>' : ""} <span>${esc(x.ts)}</span><br><small>${esc(x.id)}</small></div>`;
    }).join("");
  } catch { box.textContent = "Gateway not reachable (set MEDLAB_URL / MEDLAB_API_KEY)."; }
}
$("refresh").onclick = loadRuns; loadRuns();
