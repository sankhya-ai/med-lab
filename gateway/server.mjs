// Med-lab gateway: one API-key-protected HTTP front for all six models.
// No dependencies. Run: GATEWAY_API_KEY=... node gateway/server.mjs
import http from "node:http";
import { appendFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { MODELS, mock } from "./models.mjs";
import { adapters } from "./formats.mjs";

const PORT = Number(process.env.PORT ?? 8787);
const KEY = process.env.GATEWAY_API_KEY;
const LOG = process.env.RESULTS_DIR ?? "./results";
const TIMEOUT_MS = Number(process.env.BACKEND_TIMEOUT_MS ?? 600000);
const BANNER = "Research use only. Not a medical device. Not for clinical decisions.";
const MAX_BODY = 1_000_000;
// Strings longer than this are fingerprinted instead of stored verbatim. Keeps prompts
// (the part worth auditing) and drops base64 images and long sequences.
const MAX_FIELD = Number(process.env.LEDGER_MAX_FIELD ?? 4096);

export function createServer() {
  if (!KEY) throw new Error("GATEWAY_API_KEY is required");
  mkdirSync(LOG, { recursive: true });
  return http.createServer(async (req, res) => {
    const send = (code, obj) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(obj));
    };
    try {
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/healthz") return send(200, { ok: true });
      if (!authed(req)) return send(401, { error: "invalid api key" });
      if (req.method === "GET" && url.pathname === "/v1/models")
        return send(200, Object.entries(MODELS).map(([id, m]) => ({
          id, about: m.about, live: Boolean(process.env[m.env]) })));
      // The list is a citation index: summaries only. Fetch /v1/runs/:id for a whole record,
      // so reading the ledger cannot pour megabytes of payload into an agent's context.
      if (req.method === "GET" && url.pathname === "/v1/runs") {
        const n = Math.min(Number(url.searchParams.get("limit") ?? 20), 200);
        return send(200, readRuns().slice(-n).reverse().map(summary));
      }
      const rm = url.pathname.match(/^\/v1\/runs\/([0-9a-f-]{36})$/);
      if (req.method === "GET" && rm) {
        const hit = readRuns().find((r) => r.id === rm[1]);
        return hit ? send(200, hit) : send(404, { error: "run not found" });
      }
      const m = url.pathname.match(/^\/v1\/models\/([a-z0-9]+)\/run$/);
      if (req.method === "POST" && m) {
        const name = m[1];
        if (!MODELS[name]) return send(404, { error: "unknown model" });
        const input = JSON.parse(await body(req));
        const id = randomUUID();
        const out = await run(name, input);
        const record = { id, ts: new Date().toISOString(), model: name, input: elide(input), result: out, notice: BANNER };
        appendFileSync(`${LOG}/runs.jsonl`, JSON.stringify(record) + "\n");
        return send(200, record);
      }
      send(404, { error: "not found" });
    } catch (e) {
      send(e.status ?? 500, { error: String(e.message ?? e) });
    }
  });
}

// Replaces a big string with a verifiable fingerprint: the ledger stays an audit record
// (you can prove which image was sent) without carrying the bytes. Walks arrays and objects.
export function elide(v) {
  if (typeof v === "string") {
    if (v.length <= MAX_FIELD && !v.startsWith("data:")) return v;
    const sha = createHash("sha256").update(v).digest("hex").slice(0, 16);
    const kind = v.startsWith("data:") ? (v.match(/^data:([\w/+.-]+)/)?.[1] ?? "data") : "text";
    return `<elided ${kind}, ${Buffer.byteLength(v)} bytes, sha256:${sha}>`;
  }
  if (Array.isArray(v)) return v.map(elide);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, elide(x)]));
  return v;
}

// One line per run: enough to cite it and decide whether to fetch it in full.
export function summary(r) {
  return { id: r.id, ts: r.ts, model: r.model, mock: r.result?.mock ?? null,
    input_keys: Object.keys(r.input ?? {}), bytes: Buffer.byteLength(JSON.stringify(r)), notice: r.notice };
}

function readRuns() {
  const f = `${LOG}/runs.jsonl`;
  if (!existsSync(f)) return [];
  return readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

function authed(req) {
  const got = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, ""));
  const want = Buffer.from(KEY);
  return got.length === want.length && timingSafeEqual(got, want);
}

async function body(req) {
  let s = "";
  for await (const c of req) {
    s += c;
    if (s.length > MAX_BODY) throw Object.assign(new Error("body too large"), { status: 413 });
  }
  return s || "{}";
}

async function run(name, input) {
  const m = MODELS[name];
  const ad = adapters[name];
  const req = ad.request(input); // validates input in mock mode too
  const base = process.env[m.env];
  if (!base) return mock(name, input);
  const headers = { "content-type": "application/json" };
  if (process.env.BACKEND_API_KEY) headers.authorization = `Bearer ${process.env.BACKEND_API_KEY}`;
  const json = ad.modelId ? { model: ad.modelId, ...req.json } : req.json;
  const r = await fetch(`${base}${req.path}`, { method: "POST", headers, body: JSON.stringify(json),
    signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw Object.assign(new Error(`backend ${name} returned ${r.status}`), { status: 502 });
  return { mock: false, model: name, output: ad.parse(await r.json()) };
}

if (import.meta.url === `file://${process.argv[1]}`)
  createServer().listen(PORT, () => console.log(`med-lab gateway on :${PORT}`));
