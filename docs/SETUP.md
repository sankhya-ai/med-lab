# Setup: keys, backends, formats

Research use only. Not a medical device. Not for clinical decisions. Do not send patient data to a model you have not reviewed for that use.

## Keys
| Need | Where | Used for |
|---|---|---|
| `GATEWAY_API_KEY` | you choose a long random string | clients (the dsh plugin) authenticate to the gateway |
| Hugging Face token | huggingface.co/settings/tokens, after accepting the licence on each model page (MedGemma 2, CellGemma, TxGemma are gated) | the GPU host downloads weights |
| `NGC_API_KEY` | ngc.nvidia.com | pulling the OpenFold3, Boltz-2 and Evo 2 NIM containers |
| `BACKEND_API_KEY` (optional) | you choose | gateway to backend bearer token |
| `LEDGER_MAX_FIELD` (optional) | default 4096 | longer strings, and all `data:` URIs, are stored in the ledger as a size plus sha256 instead of verbatim |

Put keys in environment variables or a secret manager. Never commit them.

## Backends and URLs
Set one URL per model on the gateway. Unset means mock mode.
| Env | Serves | Backend |
|---|---|---|
| `MEDGEMMA_URL` | google/medgemma-2-E4B-it | vLLM, `/v1/chat/completions`. Or the Mac server in `ondevice/` |
| `TXGEMMA_URL` | google/txgemma-9b-predict | vLLM, `/v1/completions` |
| `CELLGEMMA_URL` | google/cellgemma-e4b | vLLM, `/v1/completions` |
| `OPENFOLD3_URL` | OpenFold3 NIM | `/biology/openfold/openfold3/predict` |
| `BOLTZ2_URL` | Boltz-2 NIM | `/biology/mit/boltz2/predict` |
| `EVO2_URL` | Evo 2 NIM | `/biology/arc/evo2/generate` |

Not covered here (by request): deploy scripts for the GPU hosts. GPU needs: OpenFold3 32 GB+, Boltz-2 about 48 GB, Evo 2 40B Hopper only.

## What each adapter follows (sources)
- MedGemma 2: images placed before text, sampling temperature 1.0, top_p 0.95, top_k 64. https://huggingface.co/google/medgemma-2-E4B-it
- TxGemma predict: narrow TDC prompt, "Instructions: ... Answer:", short answers (max 8 tokens). https://huggingface.co/google/txgemma-9b-predict
- CellGemma: fixed template (preamble, perturbation, `Source:`, `Mean Global prediction:`, `Target:`), Gemma 4 turn wrapper, no system prompt, no special tokens added twice, output `+GENE` / `-GENE`. Turning that list into expression needs the dataset-specific ExpressionDecoder (Python), which is not included. https://huggingface.co/google/cellgemma-e4b
- Boltz-2 NIM: https://docs.nvidia.com/nim/bionemo/boltz2/inference
- OpenFold3 NIM: https://docs.nvidia.com/nim/bionemo/openfold3/example-requests
- Evo 2 NIM: https://docs.nvidia.com/nim/bionemo/evo2/latest/endpoints.html

## Images
MedGemma image input is checked by signature, not by the declared media type: a `data:` URI must carry real PNG, JPEG or WebP bytes. The tool client sniffs a local file's bytes before encoding it, so a file with a misleading extension is refused instead of being sent as an image. `http(s)` URLs are passed to the backend unchecked.

## Tests
- `npm test`: gateway smoke test, and contract tests against mock backends that follow the documented formats (request checks and documented response shapes).
- `npm run eval:medqa`: 25 public MedQA items against a live MedGemma backend, compared with Google's published 82.3% (MedGemma 2 4B). 25 items is a smoke check only. Published reference numbers are in `fixtures/published-benchmarks.json`.

## Known gaps
- No real backend has been called. All backend formats come from documentation, not from a live run.
- `dsh/brand.mjs` is pinned to the dsh client build in `dsh/package.json`. If a patch stops matching it prints a warning naming the file and what it looked for; `MEDLAB_BRAND_STRICT=1` makes that a non-zero exit.
- vLLM support for CellGemma's extended 20K gene vocabulary and the `<|turn>` wrapper was not verified.
- NIM responses beyond the documented fields (OpenFold3 score names) are passed through, not interpreted.
- No labelled TxGemma or CellGemma benchmark data is bundled; the TDC and CellGemma datasets are large and have their own licences.
