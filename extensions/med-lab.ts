import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { search, REGISTRY } from "./registry.ts";

// Configure with MEDLAB_URL (default http://localhost:8787) and MEDLAB_API_KEY.
const NOTICE = "Research use only. Not for clinical decisions.";

const TOOLS = [
  { id: "medgemma", desc: "Ask MedGemma 2 a medical question (text reasoning).", field: "prompt" },
  { id: "cellgemma", desc: "Ask CellGemma to predict a cell response to a perturbation.", field: "prompt" },
  { id: "txgemma", desc: "Ask TxGemma for a therapeutic property prediction (e.g. a drug-likeness question about a SMILES string).", field: "prompt" },
  { id: "openfold3", desc: "Predict a biomolecular structure with OpenFold3. Pass the NIM request JSON as a string.", field: "request" },
  { id: "boltz2", desc: "Predict structure and binding with Boltz-2. Pass the NIM request JSON as a string.", field: "request" },
  { id: "evo2", desc: "Run Evo 2 on a DNA sequence. Pass the NIM request JSON as a string.", field: "request" },
] as const;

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
      parameters: Type.Object({
        [t.field]: Type.String({ description: t.field === "prompt" ? "Question or task" : "Request body as JSON text" }),
      }),
      async execute(_id, params: Record<string, string>, signal) {
        const input = t.field === "prompt" ? { prompt: params.prompt } : JSON.parse(params.request);
        const out = await call(t.id, input, signal);
        const tag = out.result?.mock ? " (MOCK, no real model ran)" : "";
        return {
          content: [{ type: "text", text: `run ${out.id}${tag}\n${JSON.stringify(out.result.output, null, 2)}\n${NOTICE}` }],
          details: { runId: out.id, mock: Boolean(out.result?.mock) },
        };
      },
    });
  }
}
