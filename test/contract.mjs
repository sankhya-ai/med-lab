// Gateway against mock backends that follow the published formats.
import assert from "node:assert/strict";
import { startMocks } from "./mock-backends.mjs";
const { srv, seen, url } = await startMocks();
for (const k of ["MEDGEMMA_URL", "CELLGEMMA_URL", "TXGEMMA_URL", "OPENFOLD3_URL", "BOLTZ2_URL", "EVO2_URL"]) process.env[k] = url;
process.env.GATEWAY_API_KEY = "k"; process.env.RESULTS_DIR = "/tmp/medlab-contract";
const { createServer } = await import("../gateway/server.mjs");
const { parseCellOutput, CELLGEMMA_PREAMBLE } = await import("../gateway/formats.mjs");
const gw = createServer().listen(0); const base = `http://127.0.0.1:${gw.address().port}`;
const H = { authorization: "Bearer k", "content-type": "application/json" };
const run = async (m, body) => { const r = await fetch(`${base}/v1/models/${m}/run`, { method: "POST", headers: H, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };

const b64 = (s) => Buffer.from(s).toString("base64");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP"), Buffer.from([0, 0])]);

// MedGemma text and image (image goes before text)
let r = await run("medgemma", { prompt: "q" }); assert.equal(r.j.result.output, "B"); assert.equal(r.j.result.mock, false);
r = await run("medgemma", { prompt: "q", images: [`data:image/png;base64,${PNG.toString("base64")}`] }); assert.equal(r.j.result.output, "image seen");
const chat = seen.filter((s) => s.path === "/v1/chat/completions").at(-1).body;
assert.equal(chat.model, "google/medgemma-2-E4B-it"); assert.equal(chat.top_k, 64); assert.equal(chat.messages[0].content[0].type, "image_url");
assert.equal((await run("medgemma", { prompt: "q", images: ["file:///etc/passwd"] })).status, 400);

// An image is validated by its bytes, not its declared type: a non-image relabelled as a
// PNG (cp /etc/passwd x.png, which the client would label image/png from the extension)
// must not reach a backend.
const img = async (uri) => (await run("medgemma", { prompt: "q", images: [uri] })).status;
assert.equal(await img(`data:image/png;base64,${b64("root:x:0:0:root:/root:/bin/bash\n")}`), 400, "passwd relabelled as png");
assert.equal(await img(`data:image/png;base64,${JPEG.toString("base64")}`), 400, "jpeg bytes declared png");
assert.equal(await img("data:image/png;base64,"), 400, "empty payload");
assert.equal(await img(`data:image/gif;base64,${b64("GIF89a")}`), 400, "unsupported type");
assert.equal(await img(`data:image/png;base64,${PNG.toString("base64")}`), 200, "real png");
assert.equal(await img(`data:image/jpeg;base64,${JPEG.toString("base64")}`), 200, "real jpeg");
assert.equal(await img(`data:image/webp;base64,${WEBP.toString("base64")}`), 200, "real webp");
assert.equal(await img("https://example.org/chest.png"), 200, "remote URL passes through");

// TxGemma: the documented BBB prompt shape
const tx = "Instructions: Answer the following question about drug properties.\nContext: BBB.\nQuestion: Given a drug SMILES string, predict whether it\n(A) does not cross the BBB (B) crosses the BBB\nDrug SMILES: CN1C(=O)CN=C(C2=CCCCC2)c2cc(Cl)ccc21\nAnswer:";
r = await run("txgemma", { task_prompt: tx }); assert.equal(r.j.result.output.choice, "B");
assert.equal(seen.at(-1).body.max_tokens, 8);
assert.equal((await run("txgemma", { task_prompt: "free text question" })).status, 400);

// CellGemma: fixed template and turn wrapper
r = await run("cellgemma", { perturbation: "Drug name: Imatinib\nDrug SMILES: Cc1ccc(NC(=O)c2ccc(CN3CCN(C)CC3)cc2)cc1Nc1nccc(-c2cccnc2)n1\nConcentration: 0.5 uM", source_genes: ["ACTB", "GAPDH"], mean_global_genes: ["ACTB"] });
assert.deepEqual(r.j.result.output.up, ["GENE1", "GENE2"]); assert.deepEqual(r.j.result.output.down, ["GENE3"]);
const cp = seen.at(-1).body.prompt; assert.ok(cp.includes(CELLGEMMA_PREAMBLE) && cp.indexOf("Source:") < cp.indexOf("Mean Global prediction:") && cp.indexOf("Mean Global prediction:") < cp.indexOf("Target:"));
assert.equal((await run("cellgemma", { perturbation: "x", source_genes: ["actb"], mean_global_genes: ["ACTB"] })).status, 400);
assert.deepEqual(parseCellOutput("+A -B +c junk").up, ["A", "C"]);

// NIMs
r = await run("boltz2", { polymers: [{ molecule_type: "protein", sequence: "MKTVRQERLKSIVR" }], ligands: [{ smiles: "CC(=O)OC1=CC=CC=C1C(=O)O", predict_affinity: true }] });
assert.equal(r.j.result.output.format, "mmcif");
assert.equal((await run("boltz2", { polymers: [{ molecule_type: "protein", sequence: "MKT1" }] })).status, 400);
assert.equal((await run("boltz2", { polymers: [{ molecule_type: "protein", sequence: "MKT" }], ligands: [{ smiles: "C", predict_affinity: true }, { smiles: "CC", predict_affinity: true }] })).status, 400);
r = await run("openfold3", { molecules: [{ type: "protein", id: "A", sequence: "MKTVRQERLKSIVR" }] });
assert.equal(r.j.result.output.structure, "HEADER mock"); assert.equal(r.j.result.output.scores.plddt, 80);
assert.ok(seen.at(-1).body.inputs[0].molecules[0].msa.main.a3m.alignment.startsWith(">query"));
r = await run("evo2", { sequence: "ACGTACGT", num_tokens: 8 }); assert.equal(r.j.result.output.sequence, "ACGTACGT");
assert.equal((await run("evo2", { sequence: "ACGU" })).status, 400);

console.log("ok: contract tests (6 models, formats, validation, image signatures)");
gw.close(); srv.close();
