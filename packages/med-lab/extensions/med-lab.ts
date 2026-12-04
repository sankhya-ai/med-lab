import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { search, REGISTRY } from "./registry.ts";

// Configure with MEDLAB_URL (default http://localhost:8787) and MEDLAB_API_KEY.
const NOTICE = "Research use only. Not for clinical decisions.";

const Str = (d: string) => Type.String({ description: d });

// One entry per model: its parameters, and how to turn them into the gateway input.
const TOOLS = [
  { id: "medgemma", desc: "Ask MedGemma 2 a medical question. Optionally attach images (URLs or local file paths, e.g. a chest X-ray).",
    params: { prompt: Str("Question or task"), images: Type.Optional(Type.Array(Str("Image URL or local path"))) },
    async build(p: any) { return { prompt: p.prompt, images: await Promise.all((p.images ?? []).map(toImage)) }; } },
  { id: "txgemma", desc: "TxGemma therapeutic property prediction. task_prompt must be in TDC format: starts with 'Instructions:' and ends with 'Answer:'.",
    params: { task_prompt: Str("Full TDC-format prompt") }, async build(p: any) { return p; } },
  { id: "cellgemma", desc: "CellGemma cell response prediction. Gives residual up/down genes vs. the mean-shift baseline.",
    params: { perturbation: Str("e.g. 'Drug name: X\nDrug SMILES: ...\nConcentration: 0.5 uM' or 'Gene knockdown: ...'"),
      source_genes: Type.Array(Str("HGNC symbol"), { description: "Top expressed genes of the baseline cell, highest first, max 1000" }),
      mean_global_genes: Type.Array(Str("HGNC symbol"), { description: "Top genes of the mean-shift baseline, max 1000" }) },
    async build(p: any) { return p; } },
  { id: "openfold3", desc: "OpenFold3 structure prediction. molecules: [{type:'protein'|'dna'|'rna'|'ligand', id, sequence | smiles | ccd_codes}].",
    params: { molecules: Type.Array(Type.Any()) }, async build(p: any) { return p; } },
  { id: "boltz2", desc: "Boltz-2 structure and binding. polymers: [{molecule_type, sequence}], ligands: [{smiles|ccd, predict_affinity}].",
    params: { polymers: Type.Array(Type.Any()), ligands: Type.Optional(Type.Array(Type.Any())) }, async build(p: any) { return p; } },
  { id: "evo2", desc: "Evo 2 DNA sequence generation from a DNA prompt.",
    params: { sequence: Str("DNA prompt (A,C,G,T)"), num_tokens: Type.Optional(Type.Number()) }, async build(p: any) { return p; } },
] as const;

async function toImage(src: string): Promise<string> {
  if (/^(https?:|data:)/.test(src)) return src;
  const { readFile } = await import("node:fs/promises");
  const ext = src.split(".").pop()?.toLowerCase();
  const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
  return `data:${mime};base64,${(await readFile(src)).toString("base64")}`;
}

async function call(id: string, input: unknown, signal?: AbortSignal) {
  const key = process.env.MEDLAB_API_KEY;
  if (!key) throw new Error("MEDLAB_API_KEY is not set");
  const base = process.env.MEDLAB_URL ?? "http://localhost:8787";
  const r = await fetch(`${base}/v1/models/${id}/run`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify(input),
    signal,
  });
  if (!r.ok) throw new Error(`med-lab gateway ${r.status}: ${await r.text()}`);
  return r.json();
}

async function get(path: string, signal?: AbortSignal) {
  const key = process.env.MEDLAB_API_KEY;
  if (!key) throw new Error("MEDLAB_API_KEY is not set");
  const base = process.env.MEDLAB_URL ?? "http://localhost:8787";
  const r = await fetch(`${base}${path}`, { headers: { authorization: `Bearer ${key}` }, signal });
  if (!r.ok) throw new Error(`med-lab gateway ${r.status}: ${await r.text()}`);
  return r.json();
}

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "lab_search",
    label: "lab_search",
    description: "Find which lab model fits a task. Returns candidates with cost and input format. Call this before running a model.",
    parameters: Type.Object({ query: Type.String({ description: "What you need to do" }) }),
    async execute(_id, params: { query: string }) {
      const hits = search(params.query);
      const list = hits.length ? hits : REGISTRY;
      return { content: [{ type: "text", text: JSON.stringify(list, null, 2) }], details: {} };
    },
  });

  pi.registerTool({
    name: "lab_runs",
    label: "lab_runs",
    description: "Read the audit ledger: list recent runs, or fetch one by id. Use it to cite what was run and compare results.",
    parameters: Type.Object({ id: Type.Optional(Type.String({ description: "Run id; omit to list recent" })) }),
    async execute(_id, params: { id?: string }, signal) {
      const out = await get(params.id ? `/v1/runs/${params.id}` : "/v1/runs?limit=20", signal);
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], details: {} };
    },
  });

  for (const t of TOOLS) {
    pi.registerTool({
      name: t.id,
      label: t.id,
      description: `${t.desc} ${NOTICE}`,
      parameters: Type.Object(t.params as any),
      async execute(_id, params: any, signal) {
        const out = await call(t.id, await t.build(params), signal);
        const tag = out.result?.mock ? " (MOCK, no real model ran)" : "";
        const o = out.result.output;
        const body = typeof o === "string" ? o : JSON.stringify(o, null, 2);
        return {
          content: [{ type: "text", text: `run ${out.id}${tag}\n${body}\n${NOTICE}` }],
          details: { runId: out.id, mock: Boolean(out.result?.mock) },
        };
      },
    });
  }
}
