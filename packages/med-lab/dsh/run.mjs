#!/usr/bin/env node
// Starts DeepSeek Harness (web) with the med-lab tools plugin. Needs Node 24+, `npm i @deepseek-ai/dsh` (in dsh/),
// a DeepSeek API key set in the dsh UI, MEDLAB_API_KEY and a running gateway (npm run gateway).
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
const here = dirname(fileURLToPath(import.meta.url));
const overlay = join(mkdtempSync(join(tmpdir(), "medlab-dsh-")), "overlay.yml");
writeFileSync(overlay, `- insert:\n    - id: med-lab-tools\n      name: '${join(here, "med-lab-tools.ts")}'\n`);
const bin = join(here, "node_modules", ".bin", "dsh");
spawn(bin, ["--profile", "web", "--patch", overlay, ...process.argv.slice(2)], { stdio: "inherit" }).on("exit", (c) => process.exit(c ?? 1));
