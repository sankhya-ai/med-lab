# Med-Lab

A medical research lab: one agent app with six biomedical models as tools, a plan review step, and an audit ledger of every run. Research use only. Not a medical device. Not for clinical decisions.

**Built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)** (MIT), installed from npm as `@deepseek-ai/dsh`. The agent loop, the plan review step and the whole web UI are theirs; this repo adds the gateway, the six model tools, the lab skills and the run ledger. The UI you see is their client, rebranded at launch by `dsh/brand.mjs`. Not affiliated with or endorsed by DeepSeek.

Models: MedGemma 2, CellGemma, TxGemma, OpenFold3, Boltz-2, Evo 2. You host them and call them through one API-key gateway.

## Layout
- `gateway/`: HTTP gateway with API-key auth, per-model adapters (mock until a backend URL is set), run ledger.
- `dsh/`: the med-lab tools plugin (`med-lab-tools.ts`) and launcher (`run.mjs`, also the `med-lab` command). The tools, the capability registry and the plan guidance come from the [med-lab-tools](https://github.com/sankhya-ai/med-lab-tools) package, which serves the same tools over MCP; the plugin only adapts them to dsh.
- `skills/`: lab workflow skills (plan-and-verify, med-research).
- `eval/`, `fixtures/`: MedQA smoke check (25 public questions).
- `ondevice/`: uncompiled Swift package for on-device MedGemma (Mac/iOS), source only.
- `docs/SETUP.md`: keys, backend URLs, request formats.

## Run
Needs Node 24+.
```bash
npm test                                          # gateway smoke + contract tests
GATEWAY_API_KEY=k npm run gateway                 # mock mode on :8787
(cd dsh && npm install)                           # fetches the web app runtime from npm
MEDLAB_API_KEY=k npm start -- --no-open           # prints a http://127.0.0.1:3080/?token=... URL
```
Set a model key in the app's settings (or `DEEPSEEK_API_KEY` in the environment). Type `/plan <task>` in a session: the agent writes a lab plan and you approve it or request changes before any model runs.

To see the plan review without a model key, run `npm run demo:scripted-llm` and start the app with `DEEPSEEK_API_KEY=x DEEPSEEK_BASE_URL=http://127.0.0.1:9191`. That server is a script, not a model.

UI branding ("sankhya medlab" logo, wordmark, title, favicon) is applied by `dsh/brand.mjs`, which patches the installed client on every launch. A custom client build would be sturdier; it is blocked for now by the native addon build.

## Go live
Set one URL per model on the gateway and it switches from mock to real for that model: `MEDGEMMA_URL`, `CELLGEMMA_URL`, `TXGEMMA_URL` (vLLM), `OPENFOLD3_URL`, `BOLTZ2_URL`, `EVO2_URL` (NVIDIA NIM). Every run is appended to `results/runs.jsonl`.

The ledger keeps prompts verbatim but replaces anything over `LEDGER_MAX_FIELD` (4096 chars) and any `data:` URI with `<elided image/png, 200022 bytes, sha256:...>`, so a run stays provable without storing the image. `GET /v1/runs` returns one summary per run; `GET /v1/runs/:id` returns the whole record. Both read backwards from the end of the file and stop when they have what they need, so ledger size does not slow them down.

## Status
Checked: gateway tests pass; the app boots with the med-lab tools loaded; the plan review screen shows a lab plan (driven by the scripted server above). Not checked: a real model calling the tools, any real backend. The runtime is a developer preview. The app UI still carries the runtime's own logo and title; renaming those needs a custom client build.

## Credits
- **[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)** (MIT), installed from npm as `@deepseek-ai/dsh` — the agent runtime, plan review and web client this app runs on. `dsh/med-lab-tools.ts` is a plugin for it; `dsh/brand.mjs` rebrands its client at launch. Not affiliated with or endorsed by DeepSeek.
- **[pi agent](https://github.com/earendil-works/pi)** (MIT, Copyright Earendil Inc.) — an earlier version of this repo vendored a trimmed fork of it under `packages/`, before the move to DeepSeek Harness in `c54365f`. It is not part of the current tree, but it is still in this repository's git history.
- Model tools call models published by Google (MedGemma 2, CellGemma, TxGemma), the OpenFold Consortium, MIT (Boltz-2) and Arc Institute (Evo 2); weights are licensed by their authors and gated on Hugging Face. See `docs/SETUP.md`.
- MedQA fixture: Jin et al. 2020 ([arXiv 2009.13081](https://arxiv.org/abs/2009.13081)), MIT. See `fixtures/published-benchmarks.json`.
