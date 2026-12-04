// Registry of the six lab models. `kind` picks how a real backend is called.
//  chat : OpenAI-compatible /v1/chat/completions (vLLM serving the Gemma-family weights)
//  job  : JSON POST passthrough to an NVIDIA NIM style endpoint
// Backend URL comes from <ENV>; unset means mock mode for that model.
export const MODELS = {
  medgemma: { kind: "chat", env: "MEDGEMMA_URL", hfId: "google/medgemma-2-E4B-it",
    about: "Medical text and image reasoning (MedGemma 2: E4B, 26B-A4B)." },
  cellgemma: { kind: "chat", env: "CELLGEMMA_URL", hfId: "google/cellgemma-e4b",
    about: "Predicts cell responses to perturbations (CellGemma E4B)." },
  txgemma: { kind: "chat", env: "TXGEMMA_URL", hfId: "google/txgemma-9b-predict",
    about: "Therapeutics property prediction (TxGemma 2B/9B/27B)." },
  openfold3: { kind: "job", env: "OPENFOLD3_URL", path: "/biology/openfold/openfold3/predict",
    about: "Biomolecular structure prediction (OpenFold3)." },
  boltz2: { kind: "job", env: "BOLTZ2_URL", path: "/biology/mit/boltz2/predict",
    about: "Structure and binding affinity (Boltz-2)." },
  evo2: { kind: "job", env: "EVO2_URL", path: "/biology/arc/evo2/generate",
    about: "Genomic sequence modelling and generation (Evo 2)." },
};

export function mock(name, input) {
  const stamp = { mock: true, model: name };
  switch (name) {
    case "medgemma":
    case "cellgemma":
    case "txgemma":
      return { ...stamp, output: `[mock ${name}] would answer: ${String(input.prompt ?? "").slice(0, 200)}` };
    case "openfold3":
      return { ...stamp, output: { structure_format: "mmcif", plddt_mean: 0.0, note: "no real prediction" } };
    case "boltz2":
      return { ...stamp, output: { affinity: null, note: "no real prediction" } };
    default:
      return { ...stamp, output: { sequence: "", note: "no real generation" } };
  }
}
