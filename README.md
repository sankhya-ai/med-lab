# Med-Lab harness

A biomedical research agent harness. Research use only. Not a medical device. Not for clinical decisions.

It is a trimmed fork of the [pi agent](https://github.com/earendil-works/pi) (MIT, Copyright Earendil Inc., see LICENSE) with a med-lab package bundled in. Six model tools (MedGemma 2, CellGemma, TxGemma, OpenFold3, Boltz-2, Evo 2) sit behind one API-key gateway you host.

## Layout
- `ondevice/`: uncompiled Swift package for on-device MedGemma (Mac/iOS), source only.
- `packages/med-lab`: launcher (`medlab`), extension, skills, system prompt, gateway, eval, tests. Start here.
- `packages/coding-agent`, `agent`, `ai`, `tui`, `schema`, `telemetry`, `codemode`, `mcp`: the agent runtime, kept from upstream.

## Run
```bash
npm install --legacy-peer-deps --ignore-scripts
npm run hydrate:model-data && npm run build
cd packages/med-lab
GATEWAY_API_KEY=secret npm run gateway   # mock mode until backend URLs are set
MEDLAB_API_KEY=secret npm start          # medlab launcher
npm test
```
Backends and keys: `packages/med-lab/docs/SETUP.md`.

## What was removed from upstream
`chord`, `durable`, `env`, `evals` packages, `apps/`, nix, upstream CI/release workflows, husky hooks, release and publish scripts, examples, the standalone-bundle build step. Upstream docs remain in `packages/coding-agent/docs`.

## Status
See the PR description for what is and is not verified.
