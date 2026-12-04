#!/usr/bin/env node
// Med-Lab launcher: runs the bundled agent with the med-lab extension, skills and system prompt preloaded.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const cli = join(root, "..", "coding-agent", "dist", "cli.js");
const args = [
  cli,
  "-e", join(root, "extensions", "med-lab.ts"),
  "--skill", join(root, "skills"),
  "--append-system-prompt", join(root, "SYSTEM.md"),
  ...process.argv.slice(2),
];
const child = spawn(process.execPath, args, { stdio: "inherit", env: process.env });
child.on("exit", (code, sig) => process.exit(code ?? (sig ? 1 : 0)));
