#!/usr/bin/env node
// Med-Lab launcher: starts the web app (built on DeepSeek Harness) with the med-lab tools and lab plan guidance. Needs Node 24+, `npm i @deepseek-ai/dsh` (in dsh/),
// a DeepSeek API key set in the dsh UI, MEDLAB_API_KEY and a running gateway (npm run gateway).
import { writeFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "package.json"));
const overlay = join(mkdtempSync(join(tmpdir(), "medlab-dsh-")), "overlay.yml");
// Tools, registry and plan guidance all come from the med-lab-tools package (see med-lab-tools.ts).
let guidance;
try {
  guidance = readFileSync(require.resolve("med-lab-tools/plan-guidance.md"), "utf8");
} catch {
  console.error("med-lab-tools is not installed. Run: cd dsh && npm install");
  process.exit(1);
}
writeFileSync(overlay, `- insert:\n    - id: med-lab-tools\n      name: '${join(here, "med-lab-tools.ts")}'\n- id: plan-mode\n  config:\n    section: ${JSON.stringify(guidance)}\n`);
await import("./brand.mjs");
const bin = join(here, "node_modules", ".bin", "dsh");
spawn(bin, ["--profile", "web", "--patch", overlay, ...process.argv.slice(2)], { stdio: "inherit" }).on("exit", (c) => process.exit(c ?? 1));
