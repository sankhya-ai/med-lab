# Med-Lab package

The med-lab part of the harness: extension, skills, gateway and eval that turn the agent into a biomedical research lab. Six model tools (MedGemma 2, CellGemma, TxGemma, OpenFold3, Boltz-2, Evo 2) call one API-key gateway. Research use only. Not a medical device.

## Status
Draft. The gateway runs in mock mode until a model backend URL is set. Loaded by the medlab launcher; see root README for verification status.

## Run
```bash
GATEWAY_API_KEY=secret npm run gateway     # mock mode, port 8787
npm test                                   # smoke test
MEDLAB_API_KEY=secret npm start
```

## UI
`npm run ui` starts a web UI at http://127.0.0.1:3080. It runs the agent (pi, RPC mode) behind the scenes and shows chat, tool-call cards (mock results are badged and never shown as findings), a 3D structure viewer for PDB/mmCIF results (3Dmol.js from a CDN, needs internet) and the run ledger (set `MEDLAB_URL`, `MEDLAB_API_KEY`). Not yet built: plan review/approve step, result charts. Tested only against a fake agent plus a real `pi --mode rpc` start; never with a real model.

## DeepSeek Harness (dsh) front end
The same tools also load into DeepSeek Harness as a plugin (`dsh/med-lab-tools.ts`). Node 24+ required.
```bash
cd dsh && npm install && cd ..
GATEWAY_API_KEY=k npm run gateway &
MEDLAB_API_KEY=k npm run dsh -- --no-open   # web UI on 127.0.0.1:3080, set the model key in its settings
```
Checked: boots, the plugin module is accepted by its config loader, UI serves. Not checked: a model calling the tools (no DeepSeek key here).

## Go live
Set one URL per model on the gateway, and it switches from mock to real for that model:
`MEDGEMMA_URL`, `CELLGEMMA_URL`, `TXGEMMA_URL` (vLLM, OpenAI-compatible), `OPENFOLD3_URL`, `BOLTZ2_URL`, `EVO2_URL` (NVIDIA NIM). `BACKEND_API_KEY` is sent to backends if set.

GPU needs per model are in the vendor docs (OpenFold3 32 GB+, Boltz-2 about 48 GB, Evo 2 40B needs Hopper). Run heavy models as on-demand jobs.

Every run is appended to `results/runs.jsonl`.

## Harness design
Built on three mechanisms the MedicalHarness study (arXiv 2610.05778) isolates: tool exposure (models found via `lab_search`, not all listed), planning (`plan-and-verify` skill) and context (every run in an auditable ledger, read back with `lab_runs`). Pattern borrowed from Biomni (Science, 2026): plan the task, find tools, run, keep an auditable record.

## Real backends
See docs/SETUP.md for keys, URLs and the formats each adapter follows. `npm test` runs the smoke and contract tests.
