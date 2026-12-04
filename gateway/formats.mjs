// Request and response formats for each model, taken from the published model cards and
// NVIDIA NIM docs (links in docs/SETUP.md). Pure functions, no network, fully testable.
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

export const CELLGEMMA_PREAMBLE =
  "Examine how the single-cell sample, captured in 'Source:', responds " +
  "transcriptionally to the perturbation under the stated experimental " +
  "conditions. You are given the dataset-wide average prediction in 'Mean " +
  "Global prediction:' and you need to predict the residual from that mean " +
  "to the true final expression.";

// An image is what its bytes say it is, not what its data: URI claims. A caller that
// base64-encodes a local file guesses the media type from the filename, so the declared
// type is attacker- (or mistake-) controlled: cp /etc/passwd x.png would otherwise be
// accepted as a PNG and forwarded to the model. Checked here because this is the last
// point before the bytes leave for a backend.
const SIGNATURES = {
  "image/png": (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => b.length >= 12 && b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
};

export function checkImage(uri) {
  if (/^https?:\/\//.test(uri)) return uri; // a remote URL is fetched by the backend, not us
  const m = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=\s]*)$/.exec(uri);
  if (!m) throw bad("image must be an http(s) URL or a base64 data URI (png, jpeg or webp)");
  let bytes;
  try { bytes = Buffer.from(m[2], "base64"); } catch { throw bad("image data URI is not valid base64"); }
  if (!bytes.length) throw bad("image data URI is empty");
  if (!SIGNATURES[m[1]](bytes))
    throw bad(`image is declared ${m[1]} but its bytes are not ${m[1]}: send a real image`);
  return uri;
}

const PROTEIN = /^[ACDEFGHIKLMNPQRSTVWYX]+$/;
const DNA = /^[ACGT]+$/;
const RNA = /^[ACGU]+$/;

export const adapters = {
  // MedGemma 2 via vLLM chat. Model card: images go before text; Gemma 4 sampling defaults.
  medgemma: {
    modelId: "google/medgemma-2-E4B-it",
    request(input) {
      if (typeof input.prompt !== "string" || !input.prompt) throw bad("prompt is required");
      const images = input.images ?? [];
      if (!Array.isArray(images) || images.length > 8) throw bad("images must be an array of at most 8");
      for (const u of images) checkImage(u);
      const content = images.length
        ? [...images.map((url) => ({ type: "image_url", image_url: { url } })), { type: "text", text: input.prompt }]
        : input.prompt;
      const messages = [];
      if (input.system) messages.push({ role: "system", content: input.system });
      messages.push({ role: "user", content });
      return { path: "/v1/chat/completions",
        json: { messages, max_tokens: input.max_tokens ?? 1024, temperature: 1.0, top_p: 0.95, top_k: 64 } };
    },
    parse: (j) => j.choices?.[0]?.message?.content ?? "",
  },

  // TxGemma predict variants expect the narrow TDC prompt: "Instructions: ... Answer:".
  txgemma: {
    modelId: "google/txgemma-9b-predict",
    request(input) {
      let p = input.task_prompt;
      if (!p) {
        const { instructions, context, question, input: x } = input;
        if (!instructions || !question || !x) throw bad("give task_prompt, or instructions + question + input");
        p = `Instructions: ${instructions}\n${context ? `Context: ${context}\n` : ""}Question: ${question}\n${x}\nAnswer:`;
      }
      if (!p.startsWith("Instructions:") || !p.trimEnd().endsWith("Answer:"))
        throw bad('TxGemma predict needs the TDC format: starts with "Instructions:" and ends with "Answer:"');
      return { path: "/v1/completions", json: { prompt: p, max_tokens: 8, temperature: 0 } };
    },
    parse: (j) => {
      const text = (j.choices?.[0]?.text ?? "").trim();
      const m = text.match(/^\(?([A-Z])\)?/);
      return { text, choice: m ? m[1] : null };
    },
  },

  // CellGemma: fixed template, no system prompt, Gemma 4 turn wrapper, residual DEG list out.
  cellgemma: {
    modelId: "google/cellgemma-e4b",
    request(input) {
      const { perturbation, source_genes, mean_global_genes } = input;
      if (!perturbation) throw bad("perturbation is required (e.g. 'Drug name: ...\\nDrug SMILES: ...\\nConcentration: 0.5 uM')");
      for (const [k, v] of Object.entries({ source_genes, mean_global_genes })) {
        if (!Array.isArray(v) || !v.length || v.length > 1000) throw bad(`${k} must be 1-1000 gene symbols, highest expressed first`);
        if (v.some((g) => typeof g !== "string" || g !== g.toUpperCase() || /\s/.test(g))) throw bad(`${k} must be uppercase HGNC symbols`);
      }
      const prompt = `${input.preamble ?? CELLGEMMA_PREAMBLE}\n\n${perturbation}\n\n` +
        `Source: ${source_genes.join(" ")}\n\nMean Global prediction: ${mean_global_genes.join(" ")}\nTarget: `;
      return { path: "/v1/completions",
        json: { prompt: `<bos><|turn>user\n${prompt}<turn|>\n<|turn>model\n`, add_special_tokens: false,
          max_tokens: input.max_tokens ?? 8192, temperature: input.temperature ?? 0.7, stop: ["<turn|>"], skip_special_tokens: true } };
    },
    parse: (j) => parseCellOutput(j.choices?.[0]?.text ?? ""),
  },

  // OpenFold3 NIM. Single input per request.
  openfold3: {
    path: "/biology/openfold/openfold3/predict",
    request(input) {
      if (!Array.isArray(input.molecules) || !input.molecules.length) throw bad("molecules is required");
      const molecules = input.molecules.map((m) => {
        if (!["protein", "dna", "rna", "ligand"].includes(m.type)) throw bad(`unknown molecule type ${m.type}`);
        if (m.type === "protein") {
          if (!PROTEIN.test(m.sequence ?? "")) throw bad("protein sequence must be one-letter amino acid codes");
          // The NIM docs always show an MSA; a query-only a3m is their minimal example.
          return { ...m, msa: m.msa ?? { main: { a3m: { alignment: `>query\n${m.sequence}`, format: "a3m" } } } };
        }
        if (m.type === "ligand" && !m.smiles && !m.ccd_codes) throw bad("ligand needs smiles or ccd_codes");
        return m;
      });
      return { path: this.path, json: { inputs: [{ input_id: input.input_id ?? "run", molecules }], output_format: input.output_format ?? "pdb" } };
    },
    parse(j) {
      const o = j.outputs?.[0] ?? {};
      const best = o.structures_with_scores?.[0] ?? {};
      const { structure, ...scores } = best;
      return { structure, scores, n_structures: o.structures_with_scores?.length ?? 0 };
    },
  },

  // Boltz-2 NIM.
  boltz2: {
    path: "/biology/mit/boltz2/predict",
    request(input) {
      const { polymers, ligands = [] } = input;
      if (!Array.isArray(polymers) || polymers.length < 1 || polymers.length > 12) throw bad("polymers must have 1-12 entries");
      for (const p of polymers) {
        const re = { protein: PROTEIN, dna: DNA, rna: RNA }[p.molecule_type];
        if (!re) throw bad('molecule_type must be "protein", "dna" or "rna"');
        if (!p.sequence || p.sequence.length > 4096 || !re.test(p.sequence)) throw bad(`invalid ${p.molecule_type} sequence (1-4096 valid characters)`);
      }
      if (ligands.length > 20) throw bad("at most 20 ligands");
      for (const l of ligands) if (Boolean(l.ccd) === Boolean(l.smiles)) throw bad("each ligand needs exactly one of ccd or smiles");
      if (ligands.filter((l) => l.predict_affinity).length > 1) throw bad("only one ligand may set predict_affinity");
      const json = { polymers, ligands };
      for (const k of ["recycling_steps", "sampling_steps", "diffusion_samples", "sampling_steps_affinity", "diffusion_samples_affinity", "constraints"])
        if (input[k] !== undefined) json[k] = input[k];
      return { path: this.path, json };
    },
    parse(j) {
      const { structures, ...rest } = j;
      return { structure: structures?.[0]?.structure, format: structures?.[0]?.format, scores: rest };
    },
  },

  // Evo 2 NIM generate endpoint.
  evo2: {
    path: "/biology/arc/evo2/generate",
    request(input) {
      if (!DNA.test(input.sequence ?? "")) throw bad("sequence must be DNA (A, C, G, T)");
      const json = { sequence: input.sequence };
      for (const k of ["num_tokens", "temperature", "top_k", "top_p", "random_seed", "enable_sampled_probs"])
        if (input[k] !== undefined) json[k] = input[k];
      return { path: this.path, json };
    },
    parse: (j) => ({ sequence: j.sequence, sampled_probs: j.sampled_probs ?? null, elapsed_ms: j.elapsed_ms }),
  },
};

export function parseCellOutput(text) {
  const t = text.trim().split(/\s+/).filter(Boolean);
  return {
    up: t.filter((x) => x.startsWith("+")).map((x) => x.slice(1).toUpperCase()),
    down: t.filter((x) => x.startsWith("-")).map((x) => x.slice(1).toUpperCase()),
    note: "Residual DEGs relative to the mean-shift baseline. Turning this into expression needs the dataset-specific ExpressionDecoder (Python, not run here).",
  };
}
