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
const overlay = join(mkdtempSync(join(tmpdir(), "medlab-dsh-")), "overlay.yml");
const guidance = readFileSync(createRequire(import.meta.url).resolve("med-lab-tools/plan-guidance.md"), "utf8");
writeFileSync(overlay, `- insert:\n    - id: med-lab-tools\n      name: '${join(here, "lab-tools-plugin.ts")}'\n- id: plan-mode\n  config:\n    section: ${JSON.stringify(guidance)}\n`);
await import("./brand.mjs");
const bin = join(here, "node_modules", ".bin", "dsh");
spawn(bin, ["--profile", "web", "--patch", overlay, ...process.argv.slice(2)], { stdio: "inherit" }).on("exit", (c) => process.exit(c ?? 1));
