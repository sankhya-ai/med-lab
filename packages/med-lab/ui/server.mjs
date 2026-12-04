#!/usr/bin/env node
// Med-Lab UI server. Runs pi in RPC mode behind the scenes and streams its events to the browser (SSE).
// No dependencies. Env: UI_PORT (3080), MEDLAB_URL + MEDLAB_API_KEY (gateway, for the run ledger panel),
// MEDLAB_PI_CMD (override the agent command, used by tests).
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.UI_PORT ?? 3080);
const GATEWAY = process.env.MEDLAB_URL ?? "http://localhost:8787";
const KEY = process.env.MEDLAB_API_KEY ?? "";
const root = join(here, "..");

const cmd = process.env.MEDLAB_PI_CMD
  ? process.env.MEDLAB_PI_CMD.split(" ")
  : [process.execPath, join(root, "bin", "medlab.mjs"), "--mode", "rpc", "--no-session"];
const agent = spawn(cmd[0], cmd.slice(1), { stdio: ["pipe", "pipe", "pipe"], env: process.env });
agent.on("exit", (c) => { console.error(`agent exited (${c})`); broadcast({ type: "ui_agent_exit", code: c }); });
agent.stderr.on("data", (d) => process.stderr.write(d));

const clients = new Set();
const history = []; // replayed to new browser tabs
function broadcast(rec) {
  if (rec.type !== "message_update") history.push(rec);
  if (history.length > 2000) history.shift();
  const data = `data: ${JSON.stringify(rec)}\n\n`;
  for (const r of clients) r.write(data);
}

// Strict LF framing, as the RPC doc requires (no readline: it splits on U+2028).
let buf = "";
agent.stdout.setEncoding("utf8");
agent.stdout.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).replace(/\r$/, "");
    buf = buf.slice(i + 1);
    if (!line) continue;
    try { const rec = JSON.parse(line); stream(rec); } catch { /* ignore non-JSON */ }
  }
});
function stream(rec) {
  // message_update carries streaming deltas; forward them live but keep history small
  const data = `data: ${JSON.stringify(rec)}\n\n`;
  if (rec.type !== "message_update") history.push(rec);
  for (const r of clients) r.write(data);
}

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  try {
    if (url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      for (const rec of history) res.write(`data: ${JSON.stringify(rec)}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (req.method === "POST" && url.pathname === "/prompt") {
      const body = JSON.parse(await readBody(req));
      if (typeof body.message !== "string" || !body.message.trim()) { res.writeHead(400); return res.end("message required"); }
      agent.stdin.write(JSON.stringify({ id: `ui-${Date.now()}`, type: "prompt", message: body.message }) + "\n");
      res.writeHead(202); return res.end("ok");
    }
    if (req.method === "POST" && url.pathname === "/abort") {
      agent.stdin.write(JSON.stringify({ type: "abort" }) + "\n");
      res.writeHead(202); return res.end("ok");
    }
    if (url.pathname === "/api/runs") {
      const r = await fetch(`${GATEWAY}/v1/runs`, { headers: KEY ? { authorization: `Bearer ${KEY}` } : {} });
      res.writeHead(r.status, { "content-type": "application/json" });
      return res.end(await r.text());
    }
    const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
    if (file.includes("..")) { res.writeHead(400); return res.end(); }
    const ext = file.slice(file.lastIndexOf("."));
    res.writeHead(200, { "content-type": MIME[ext] ?? "text/plain" });
    res.end(readFileSync(join(here, "public", file)));
  } catch (e) {
    res.writeHead(e.code === "ENOENT" ? 404 : 502); res.end(String(e.message ?? e));
  }
});
function readBody(req) { return new Promise((ok, no) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => ok(b)); req.on("error", no); }); }
server.listen(PORT, "127.0.0.1", () => console.log(`Med-Lab UI on http://127.0.0.1:${PORT} (research use only)`));
process.on("SIGINT", () => { agent.stdin.end(); setTimeout(() => process.exit(0), 500); });
