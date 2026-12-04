// Scores a live MedGemma gateway on the 25 public MedQA items and compares with the published number.
// Usage: MEDLAB_URL=... MEDLAB_API_KEY=... node eval/medqa.mjs
// 25 items is a smoke check: one item is 4 points, so do not read small differences as signal.
import { readFileSync } from "node:fs";
const items = JSON.parse(readFileSync(new URL("../fixtures/medqa-test-25.json", import.meta.url)));
const pub = JSON.parse(readFileSync(new URL("../fixtures/published-benchmarks.json", import.meta.url)));
const base = process.env.MEDLAB_URL ?? "http://localhost:8787";
const key = process.env.MEDLAB_API_KEY;
if (!key) { console.error("MEDLAB_API_KEY required"); process.exit(1); }

let right = 0, mock = 0;
for (const it of items) {
  const opts = Object.entries(it.options).map(([k, v]) => `${k}. ${v}`).join("\n");
  const prompt = `${it.question}\n\n${opts}\n\nAnswer with the single letter of the correct option only.`;
  const r = await fetch(`${base}/v1/models/medgemma/run`, { method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ prompt, max_tokens: 16 }) });
  const j = await r.json();
  if (j.result?.mock) { mock++; continue; }
  const letter = String(j.result?.output ?? "").match(/\b([A-D])\b/)?.[1];
  if (letter === it.answer) right++;
}
if (mock === items.length) { console.log("All results are MOCK: nothing to score. Point MEDGEMMA_URL at a real backend."); process.exit(2); }
const acc = (100 * right) / (items.length - mock);
const ref = pub["medgemma-2-4b"].text["MedQA (4-op) accuracy"];
console.log(`MedQA ${right}/${items.length - mock} = ${acc.toFixed(1)}% (published MedGemma 2 4B: ${ref}%).`);
console.log(acc < ref - 20 ? "Far below the published score: check the prompt format, sampling and model id." : "Within a plausible range for 25 items.");
