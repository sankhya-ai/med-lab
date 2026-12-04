process.env.GATEWAY_API_KEY = "test-key";
process.env.RESULTS_DIR = "/tmp/medlab-test-results";
import { rmSync } from "node:fs";
rmSync(process.env.RESULTS_DIR, { recursive: true, force: true }); // ledger assertions need a clean slate
const { createServer } = await import("../gateway/server.mjs");
import assert from "node:assert/strict";
const s = createServer().listen(0);
const base = `http://127.0.0.1:${s.address().port}`;
const VALID = {
  medgemma: { prompt: "hi" },
  txgemma: { task_prompt: "Instructions: x\nQuestion: y\nAnswer:" },
  cellgemma: { perturbation: "Drug name: x", source_genes: ["ACTB"], mean_global_genes: ["ACTB"] },
  openfold3: { molecules: [{ type: "protein", sequence: "MKT" }] },
  boltz2: { polymers: [{ molecule_type: "protein", sequence: "MKT" }] },
  evo2: { sequence: "ACGT" },
};
const H = { authorization: "Bearer test-key", "content-type": "application/json" };
assert.equal((await fetch(`${base}/v1/models`)).status, 401);
assert.equal((await fetch(`${base}/v1/models`, { headers: { authorization: "Bearer bad" } })).status, 401);
const list = await (await fetch(`${base}/v1/models`, { headers: H })).json();
assert.equal(list.length, 6);
for (const m of list) {
  const r = await fetch(`${base}/v1/models/${m.id}/run`, { method: "POST", headers: H, body: JSON.stringify(VALID[m.id]) });
  const j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.result.mock, true); assert.ok(j.notice);
}
assert.equal((await fetch(`${base}/v1/models/nope/run`, { method: "POST", headers: H, body: "{}" })).status, 404);
const runs = await (await fetch(`${base}/v1/runs?limit=3`, { headers: H })).json();
assert.equal(runs.length, 3);
assert.equal((await (await fetch(`${base}/v1/runs/${runs[0].id}`, { headers: H })).json()).id, runs[0].id);
assert.equal((await fetch(`${base}/v1/runs/00000000-0000-0000-0000-000000000000`, { headers: H })).status, 404);

// The ledger fingerprints big payloads instead of storing them, and the list is summaries only.
// A real PNG signature: the gateway checks an image's bytes, not its declared type.
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(150_000, 7)]);
const image = `data:image/png;base64,${png.toString("base64")}`;
const big = await (await fetch(`${base}/v1/models/medgemma/run`, { method: "POST", headers: H,
  body: JSON.stringify({ prompt: "read this x-ray", images: [image] }) })).json();
assert.match(big.input.images[0],
  new RegExp(`^<elided image/png, ${Buffer.byteLength(image)} bytes, sha256:[0-9a-f]{16}>$`));
assert.equal(big.input.prompt, "read this x-ray", "prompts stay verbatim: they are the auditable part");
const full = await (await fetch(`${base}/v1/runs/${big.id}`, { headers: H })).json();
assert.equal(full.input.images[0], big.input.images[0], "stored record matches what was returned");
const listed = await (await fetch(`${base}/v1/runs?limit=20`, { headers: H })).json();
const body20 = JSON.stringify(listed);
assert.ok(!body20.includes(png.toString("base64").slice(64, 128)), "no payload bytes in the list");
assert.ok(body20.length < 4000, `list stays small, got ${body20.length} bytes`);
assert.deepEqual(listed[0].input_keys, ["prompt", "images"]);
assert.equal(listed[0].mock, true);
assert.ok(listed[0].bytes < 10_000, "bytes reports the stored (elided) size, not the payload");
console.log("ok: 6 models, auth, mock, logging, elided ledger, summary list");
s.close();
