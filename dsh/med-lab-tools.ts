// Med-Lab tools as a DeepSeek Harness (dsh) plugin. Research use only.
//
// The tool definitions, the capability registry and the gateway client all come from the
// med-lab-tools package, which also serves the same tools over MCP. One source, two
// harnesses: a model added to the registry there appears here without an edit.
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
// @ts-ignore -- plain JS package, no bundled types
import { TOOLS } from 'med-lab-tools/tools'
// @ts-ignore -- plain JS, tested by test/dsh-plugin.mjs
import { parameters } from './schema-to-params.mjs'

export const name = 'med-lab-tools'
export const inject = ['tools']

interface LabTool {
  name: string
  description: string
  inputSchema: { properties?: Record<string, any>; required?: string[] }
  execute: (args: any) => Promise<string>
}

export function apply(ctx: Context) {
  for (const tool of TOOLS as LabTool[]) {
    ctx.tools.register(defineTool({
      name: tool.name,
      description: tool.description,
      parameters: parameters(tool.inputSchema) as any,
      output: { schema: { type: 'string' }, render: (_a: any, v: string) => [{ type: 'text', text: v }] },
      execute: (args: any) => tool.execute(args),
    }))
  }
}
