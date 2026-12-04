// Registry of the six lab models. `kind` picks how a real backend is called.
// Gemma-family backends: vLLM (OpenAI-compatible). The rest: NVIDIA NIM. Formats live in formats.mjs.
// Backend URL comes from <ENV>; unset means mock mode for that model.
export const MODELS = {
  medgemma: { env: "MEDGEMMA_URL", hfId: "google/medgemma-2-E4B-it",
    about: "Medical text and image reasoning (MedGemma 2: E4B, 26B-A4B)." },
  cellgemma: { env: "CELLGEMMA_URL", hfId: "google/cellgemma-e4b",
    about: "Predicts cell responses to perturbations (CellGemma E4B)." },
  txgemma: { env: "TXGEMMA_URL", hfId: "google/txgemma-9b-predict",
    about: "Therapeutics property prediction (TxGemma 2B/9B/27B)." },
  openfold3: { env: "OPENFOLD3_URL", about: "Biomolecular structure prediction (OpenFold3)." },
  boltz2: { env: "BOLTZ2_URL", about: "Structure and binding affinity (Boltz-2)." },
  evo2: { env: "EVO2_URL", about: "Genomic sequence modelling and generation (Evo 2)." },
};

// Mock outputs have the same shape as real parsed outputs (see formats.mjs), with empty values.
export function mock(name, input) {
  const stamp = { mock: true, model: name };
  const outputs = {
    medgemma: `[mock medgemma] would answer: ${String(input.prompt ?? "").slice(0, 200)}`,
    txgemma: { text: "", choice: null },
    cellgemma: { up: [], down: [], note: "mock, no prediction" },
    openfold3: { structure: null, scores: {}, n_structures: 0 },
    boltz2: { structure: null, format: "mmcif", scores: {} },
    evo2: { sequence: "", sampled_probs: null, elapsed_ms: 0 },
  };
  return { ...stamp, output: outputs[name] };
}
