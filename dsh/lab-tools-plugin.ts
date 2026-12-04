// Med-Lab tools as a DeepSeek Harness (dsh) plugin: a thin wrapper over the med-lab-tools package (shared tool core, https://github.com/sankhya-ai/med-lab-tools). Research use only.
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
// @ts-ignore plain .mjs, no types
import { TOOLS } from 'med-lab-tools/tools'

export const name = 'med-lab-tools'
export const inject = ['tools']

// JSON Schema -> dsh parameter shape (per-property `required`)
function params(schema: any) {
  const out: any = {}
  for (const [k, v] of Object.entries<any>(schema.properties ?? {})) out[k] = (schema.required ?? []).includes(k) ? { ...v, required: true } : { ...v }
  return out
}

export function apply(ctx: Context) {
  for (const t of TOOLS as any[]) {
    ctx.tools.register(defineTool({
      name: t.name,
      description: t.description,
      parameters: params(t.inputSchema),
      output: { schema: { type: 'string' }, render: (_a: any, v: string) => [{ type: 'text', text: v }] },
      execute: (args: any) => t.execute(args),
    }))
  }
}
