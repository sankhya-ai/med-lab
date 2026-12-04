// Mock backends that follow the PUBLISHED API contracts (vLLM OpenAI-compatible, NVIDIA NIM docs).
// They check the request shape the gateway sends and return documented response shapes.
import http from "node:http";

export function startMocks() {
  const seen = [];
  const srv = http.createServer(async (req, res) => {
    let b = ""; for await (const c of req) b += c;
    const j = JSON.parse(b || "{}");
    seen.push({ path: req.url, body: j });
    const out = (o) => { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
    const fail = (m) => { res.writeHead(422); res.end(m); };
    switch (req.url) {
      case "/v1/chat/completions": {
        const last = j.messages.at(-1).content;
        const parts = Array.isArray(last) ? last : [{ type: "text" }];
        // model card: images before text
        if (parts.at(-1).type !== "text") return fail("text must come last");
        const img = parts.some((p) => p.type === "image_url");
        return out({ choices: [{ message: { role: "assistant", content: img ? "image seen" : "B" } }] });
      }
      case "/v1/completions":
        if (j.prompt.startsWith("<bos><|turn>user\n")) {
          if (j.add_special_tokens !== false) return fail("cellgemma needs add_special_tokens false");
          if (!j.prompt.endsWith("Target: <turn|>\n<|turn>model\n")) return fail("bad cellgemma tail");
          return out({ choices: [{ text: "+GENE1 +GENE2 -GENE3" }] });
        }
        if (!j.prompt.trimEnd().endsWith("Answer:")) return fail("txgemma format");
        return out({ choices: [{ text: "(B)" }] });
      case "/biology/mit/boltz2/predict":
        if (!Array.isArray(j.polymers)) return fail("polymers required");
        return out({ structures: [{ structure: "data_mock", format: "mmcif" }], confidence_scores: [0.9],
          complex_plddt_scores: [0.8], affinities: {} });
      case "/biology/openfold/openfold3/predict":
        if (j.inputs?.length !== 1) return fail("exactly one input");
        return out({ outputs: [{ structures_with_scores: [{ structure: "HEADER mock", plddt: 80 }] }] });
      case "/biology/arc/evo2/generate":
        if (!j.sequence) return fail("sequence required");
        return out({ sequence: "ACGTACGT", elapsed_ms: 5 });
      default: res.writeHead(404); res.end("nope");
    }
  });
  return new Promise((r) => srv.listen(0, () => r({ srv, seen, url: `http://127.0.0.1:${srv.address().port}` })));
}
