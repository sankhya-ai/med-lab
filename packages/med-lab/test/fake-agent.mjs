// Stands in for `pi --mode rpc`: replies to a prompt with tool + text events. Test only.
let b = "";
process.stdin.on("data", (d) => { b += d; let i; while ((i = b.indexOf("\n")) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); const c = JSON.parse(l); if (c.type === "prompt") go(c); } });
const out = (o) => process.stdout.write(JSON.stringify(o) + "\n");
function go(c) {
  out({ id: c.id, type: "response", command: "prompt", success: true, data: { disposition: "started" } });
  out({ type: "agent_start" });
  out({ type: "message_start", message: { role: "user", content: c.message } });
  out({ type: "tool_execution_start", toolCallId: "t1", toolName: "medgemma", args: { prompt: c.message } });
  out({ type: "tool_execution_end", toolCallId: "t1", toolName: "medgemma", result: { content: [{ type: "text", text: '{"mock":true,"model":"medgemma"}' }] }, isError: false, durationMs: 12 });
  out({ type: "message_start", message: { role: "assistant", content: [] } });
  out({ type: "message_update", assistantMessageEvent: { type: "text_delta", delta: "Hello from fake agent\u2028ok" } });
  out({ type: "message_end", message: { role: "assistant" } });
  out({ type: "agent_settled", aborted: false });
}
