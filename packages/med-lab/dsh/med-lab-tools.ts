// Med-Lab tools as a DeepSeek Harness (dsh) plugin. Calls the med-lab gateway. Research use only.
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { readFile } from 'node:fs/promises'
import { search, REGISTRY } from '../extensions/registry.ts'

export const name = 'med-lab-tools'
export const inject = ['tools']

const NOTICE = 'Research use only. Not for clinical decisions.'
const base = () => process.env.MEDLAB_URL ?? 'http://localhost:8787'

async function gw(path: string, init: RequestInit & { signal?: AbortSignal } = {}) {
  const key = process.env.MEDLAB_API_KEY
  if (!key) throw new Error('MEDLAB_API_KEY is not set')
  const r = await fetch(`${base()}${path}`, { ...init, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` } })
  if (!r.ok) throw new Error(`med-lab gateway ${r.status}: ${await r.text()}`)
  return r.json() as Promise<any>
}

async function toImage(src: string): Promise<string> {
  if (/^(https?:|data:)/.test(src)) return src
  const ext = src.split('.').pop()?.toLowerCase()
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg'
  return `data:${mime};base64,${(await readFile(src)).toString('base64')}`
}

const str = (description: string, required = true) => ({ type: 'string', required, description }) as const

const MODELS = [
  { id: 'medgemma', description: 'Ask MedGemma 2 a medical question. Optionally attach images (URLs or local file paths, e.g. a chest X-ray).',
    parameters: { prompt: str('Question or task'), images: { type: 'array', items: { type: 'string' }, description: 'Image URLs or local paths' } },
    build: async (a: any) => ({ prompt: a.prompt, images: await Promise.all((a.images ?? []).map(toImage)) }) },
  { id: 'txgemma', description: "TxGemma therapeutic property prediction. task_prompt must be TDC format: starts with 'Instructions:' and ends with 'Answer:'.",
    parameters: { task_prompt: str('Full TDC-format prompt') }, build: async (a: any) => a },
  { id: 'cellgemma', description: 'CellGemma cell response prediction. Returns residual up/down genes vs the mean-shift baseline.',
    parameters: { perturbation: str('e.g. Drug name: X, Drug SMILES: ..., Concentration: 0.5 uM'),
      source_genes: { type: 'array', items: { type: 'string' }, required: true, description: 'Top expressed genes of the baseline cell, highest first, max 1000' },
      mean_global_genes: { type: 'array', items: { type: 'string' }, required: true, description: 'Top genes of the mean-shift baseline, max 1000' } },
    build: async (a: any) => a },
  { id: 'openfold3', description: "OpenFold3 structure prediction. molecules: [{type:'protein'|'dna'|'rna'|'ligand', id, sequence | smiles | ccd_codes}].",
    parameters: { molecules: { type: 'array', required: true, description: 'Molecule objects' } }, build: async (a: any) => a },
  { id: 'boltz2', description: 'Boltz-2 structure and binding. polymers: [{molecule_type, sequence}], ligands: [{smiles|ccd, predict_affinity}].',
    parameters: { polymers: { type: 'array', required: true, description: 'Polymer objects' }, ligands: { type: 'array', description: 'Ligand objects' } }, build: async (a: any) => a },
  { id: 'evo2', description: 'Evo 2 DNA sequence generation from a DNA prompt.',
    parameters: { sequence: str('DNA prompt (A,C,G,T)'), num_tokens: { type: 'number' } }, build: async (a: any) => a },
] as const

export function apply(ctx: Context) {
  ctx.tools.register(defineTool({
    name: 'lab_search',
    description: 'Find which lab model fits a task. Returns candidates with cost and input format. Call this before running a model.',
    parameters: { query: str('What you need to do') },
    output: { schema: { type: 'string' }, render: (_a: any, v: string) => [{ type: 'text', text: v }] },
    async execute(args: { query: string }) {
      const hits = search(args.query)
      return JSON.stringify(hits.length ? hits : REGISTRY, null, 2)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'lab_runs',
    description: 'Read the audit ledger: list recent runs, or fetch one by id. Use it to cite what was run.',
    parameters: { id: { type: 'string', description: 'Run id; omit to list recent' } },
    output: { schema: { type: 'string' }, render: (_a: any, v: string) => [{ type: 'text', text: v }] },
    async execute(args: { id?: string }) {
      return JSON.stringify(await gw(args.id ? `/v1/runs/${args.id}` : '/v1/runs?limit=20'), null, 2)
    },
  }))

  for (const m of MODELS) {
    ctx.tools.register(defineTool({
      name: m.id,
      description: `${m.description} ${NOTICE}`,
      parameters: m.parameters as any,
      output: { schema: { type: 'string' }, render: (_a: any, v: string) => [{ type: 'text', text: v }] },
      async execute(args: any) {
        const out = await gw(`/v1/models/${m.id}/run`, { method: 'POST', body: JSON.stringify(await m.build(args)) })
        const o = out.result.output
        const tag = out.result?.mock ? ' (MOCK, no real model ran)' : ''
        return `run ${out.id}${tag}\n${typeof o === 'string' ? o : JSON.stringify(o, null, 2)}\n${NOTICE}`
      },
    }))
  }
}
