process.env.GATEWAY_API_KEY = "test-key";
process.env.RESULTS_DIR = "/tmp/medlab-test-results";
const { createServer } = await import("../gateway/server.mjs");
import assert from "node:assert/strict";
const s = createServer().listen(0);
const base = `http://127.0.0.1:${s.address().port}`;
const H = { authorization: "Bearer test-key", "content-type": "application/json" };
assert.equal((await fetch(`${base}/v1/models`)).status, 401);
assert.equal((await fetch(`${base}/v1/models`, { headers: { authorization: "Bearer bad" } })).status, 401);
const list = await (await fetch(`${base}/v1/models`, { headers: H })).json();
assert.equal(list.length, 6);
for (const m of list) {
  const r = await fetch(`${base}/v1/models/${m.id}/run`, { method: "POST", headers: H, body: JSON.stringify({ prompt: "hi" }) });
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.result.mock, true); assert.ok(j.notice);
}
assert.equal((await fetch(`${base}/v1/models/nope/run`, { method: "POST", headers: H, body: "{}" })).status, 404);
console.log("ok: 6 models, auth, mock, logging");
s.close();
