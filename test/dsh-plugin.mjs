// The dsh plugin is a thin adapter over the med-lab-tools package. This checks the two
// things that adapter relies on: the schema -> dsh parameter conversion, and that the
// package's gateway client actually drives this gateway.
// Skipped unless `cd dsh && npm install` has been run, so root `npm test` stays dependency-free.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { parameters } from "../dsh/schema-to-params.mjs";

// Conversion: required moves from a list on the object to a boolean on each property.
assert.deepEqual(
  parameters({ type: "object", properties: { a: { type: "string" }, b: { type: "number" } }, required: ["a"] }),
  { a: { type: "string", required: true }, b: { type: "number", required: false } });
assert.deepEqual(parameters({ type: "object", properties: {} }), {});
assert.deepEqual(parameters({ type: "object" }), {});

const require = createRequire(new URL("../dsh/package.json", import.meta.url));
let TOOLS;
try { ({ TOOLS } = await import(pathToFileURL(require.resolve("med-lab-tools/tools")))); }
catch {
  console.log("skip: dsh-plugin (run `cd dsh && npm install` to check the med-lab-tools wiring)");
  process.exit(0);
}

// The tool surface the plugin registers, and which arguments each one demands.
const REQUIRED = {
  lab_search: ["query"], lab_runs: [], medgemma: ["prompt"], txgemma: ["task_prompt"],
  cellgemma: ["perturbation", "source_genes", "mean_global_genes"],
  openfold3: ["molecules"], boltz2: ["polymers"], evo2: ["sequence"],
};
assert.deepEqual(TOOLS.map((t) => t.name).sort(), Object.keys(REQUIRED).sort());
for (const t of TOOLS) {
  const p = parameters(t.inputSchema);
  assert.deepEqual(Object.entries(p).filter(([, v]) => v.required).map(([k]) => k).sort(),
    REQUIRED[t.name].sort(), `${t.name}: required parameters`);
  for (const [k, v] of Object.entries(p)) {
    assert.ok(v.type, `${t.name}.${k} needs a type`);
    assert.equal(typeof v.required, "boolean", `${t.name}.${k} needs a boolean required`);
  }
  assert.ok(t.description, `${t.name} needs a description`);
  assert.equal(typeof t.execute, "function", `${t.name} needs execute`);
}

// End to end: the package's client against this repo's gateway, in mock mode.
process.env.GATEWAY_API_KEY = "dsh-test-key";
process.env.RESULTS_DIR = "/tmp/medlab-dsh-test";
const { createServer } = await import("../gateway/server.mjs");
const gw = createServer().listen(0);
process.env.MEDLAB_URL = `http://127.0.0.1:${gw.address().port}`;
process.env.MEDLAB_API_KEY = "dsh-test-key";
const tool = (n) => TOOLS.find((t) => t.name === n);

assert.match(await tool("lab_search").execute({ query: "binding affinity ligand" }), /boltz2/);
const out = await tool("medgemma").execute({ prompt: "test question" });
assert.match(out, /\(MOCK, no real model ran\)/);
assert.match(out, /Research use only/);
const runId = out.match(/^run ([0-9a-f-]{36})/)?.[1];
assert.ok(runId, "the tool result carries a citable run id");

// The ledger list is summaries; the single run is whole (finding 1).
const listed = JSON.parse(await tool("lab_runs").execute({}));
assert.ok(listed.some((r) => r.id === runId));
assert.equal(listed[0].input, undefined, "list must not carry payloads");
assert.equal(JSON.parse(await tool("lab_runs").execute({ id: runId })).input.prompt, "test question");

console.log("ok: dsh plugin wiring (schema conversion, 8 tools from the package, gateway round-trip)");
gw.close();
