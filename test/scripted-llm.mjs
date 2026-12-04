// Scripted Anthropic-Messages-compatible server for demos and tests. It is NOT a model: every first turn answers with a fixed lab plan via exit_plan_mode.
import { createServer } from "node:http";
const PLAN = `# Plan: Does aspirin bind COX-2? (research only)\n\n## Question\nCheck predicted binding of aspirin to COX-2 and sanity-check with a property model.\n\n## Steps\n1. **lab_search** to confirm models for structure and binding.\n2. **Boltz-2** (GPU-heavy): polymers = COX-2 sequence, ligand = aspirin SMILES, predict_affinity = true.\n3. **TxGemma**: TDC-format prompt for aspirin ADMET properties.\n4. **MedGemma 2**: summarize both outputs against published COX-2 literature.\n\n## Checks\n- Boltz-2 affinity vs published aspirin/COX-2 data: single-model until compared.\n- All results via lab_runs with run ids.\n\n## Would change the plan\nIf Boltz-2 backend is mock, stop and report that no finding exists.`;
const sse = (res, ev, data) => res.write(`event: ${ev}\ndata: ${JSON.stringify({ type: ev, ...data })}\n\n`);
createServer((req, res) => {
  let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
    console.error(req.method, req.url);
    if (req.url.includes("/models")) { res.writeHead(200, { "content-type": "application/json" }); return res.end(JSON.stringify({ data: [{ id: "deepseek-v4-flash", type: "model", display_name: "scripted" }], has_more: false })); }
    let body = {}; try { body = JSON.parse(b); } catch {}
    const last = body.messages?.at(-1);
    const afterTool = Array.isArray(last?.content) && last.content.some((c) => c.type === "tool_result");
    res.writeHead(200, { "content-type": "text/event-stream" });
    sse(res, "message_start", { message: { id: "m1", type: "message", role: "assistant", model: body.model ?? "x", content: [], usage: { input_tokens: 10, output_tokens: 1 } } });
    if (afterTool) {
      sse(res, "content_block_start", { index: 0, content_block: { type: "text", text: "" } });
      sse(res, "content_block_delta", { index: 0, delta: { type: "text_delta", text: "Plan received. (scripted test model)" } });
      sse(res, "content_block_stop", { index: 0 });
      sse(res, "message_delta", { delta: { stop_reason: "end_turn" }, usage: { output_tokens: 5 } });
    } else {
      sse(res, "content_block_start", { index: 0, content_block: { type: "tool_use", id: "toolu_1", name: "exit_plan_mode", input: {} } });
      sse(res, "content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify({ plan: PLAN }) } });
      sse(res, "content_block_stop", { index: 0 });
      sse(res, "message_delta", { delta: { stop_reason: "tool_use" }, usage: { output_tokens: 50 } });
    }
    sse(res, "message_stop", {}); res.end();
  });
}).listen(9191, "127.0.0.1", () => console.error("fake llm :9191"));
