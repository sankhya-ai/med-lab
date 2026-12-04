// The ledger read path: reads backwards from the tail, so it must agree with a naive
// full-file parse in every case, including across the 64 KB chunk boundary and on
// multi-byte characters that straddle it.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { append, get, list } from "../gateway/ledger.mjs";

const dir = "/tmp/medlab-ledger-test";
const reset = () => { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); };
// What the old implementation did, kept as the reference answer.
const naive = () => readFileSync(`${dir}/runs.jsonl`, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));

// Missing file
reset();
assert.deepEqual(list(dir, 10), []);
assert.equal(get(dir, "nope"), null);

// Ordering: newest first, and n larger than the file is fine
const rec = (i, pad = "") => ({ id: `0000${String(i).padStart(4, "0")}-0000-4000-8000-000000000000`, ts: new Date(i * 1000).toISOString(), model: "medgemma", input: { prompt: `q${i}${pad}` }, result: { mock: true, output: "" } });
for (let i = 0; i < 5; i++) append(dir, rec(i));
assert.deepEqual(list(dir, 10).map((r) => r.input.prompt), ["q4", "q3", "q2", "q1", "q0"]);
assert.deepEqual(list(dir, 2).map((r) => r.input.prompt), ["q4", "q3"]);
assert.deepEqual(list(dir, 0), []);
assert.deepEqual(list(dir, 10), naive().reverse(), "agrees with a full parse");
assert.equal(get(dir, rec(0).id).input.prompt, "q0", "finds the oldest record");
assert.equal(get(dir, rec(4).id).input.prompt, "q4");
assert.equal(get(dir, "11111111-1111-4111-8111-111111111111"), null);

// Many records spanning several 64 KB chunks: every record must still be readable.
reset();
const N = 400;
for (let i = 0; i < N; i++) append(dir, rec(i, "x".repeat(500)));
const all = naive();
assert.ok(readFileSync(`${dir}/runs.jsonl`).length > 200_000, "file spans multiple chunks");
assert.deepEqual(list(dir, N).map((r) => r.id), all.map((r) => r.id).reverse());
assert.equal(list(dir, 1)[0].id, all.at(-1).id);
for (const i of [0, 1, 63, 199, 255, 398, 399]) assert.equal(get(dir, rec(i).id)?.ts, all[i].ts, `record ${i} across chunks`);

// Multi-byte UTF-8 straddling a chunk boundary: pad so a 3-byte char lands on byte 65536.
reset();
for (let pad = 65_500; pad < 65_560; pad += 7) {
  reset();
  append(dir, { id: "aaaaaaaa-0000-4000-8000-000000000000", note: "a".repeat(pad) + "日本語テスト" });
  append(dir, { id: "bbbbbbbb-0000-4000-8000-000000000000", note: "tail" });
  const [newest, oldest] = list(dir, 2);
  assert.equal(newest.note, "tail");
  assert.ok(oldest.note.endsWith("日本語テスト"), `multi-byte intact at pad ${pad}`);
  assert.equal(get(dir, "aaaaaaaa-0000-4000-8000-000000000000").note.length, pad + 6);
}

// A trailing line with no final newline is still read (a crash mid-append).
reset();
append(dir, rec(1));
writeFileSync(`${dir}/runs.jsonl`, readFileSync(`${dir}/runs.jsonl`, "utf8").trimEnd());
assert.equal(list(dir, 5).length, 1);

// list() must not parse the whole file: 20 000 records, read the newest 5.
reset();
for (let i = 0; i < 20_000; i++) append(dir, rec(i, "y".repeat(300)));
const t0 = performance.now();
const recent = list(dir, 5);
const ms = performance.now() - t0;
assert.equal(recent.length, 5);
assert.equal(recent[0].id, rec(19_999).id);
assert.ok(ms < 50, `list(5) over a ${(readFileSync(`${dir}/runs.jsonl`).length / 1e6).toFixed(1)} MB ledger took ${ms.toFixed(1)}ms`);
const t1 = performance.now();
assert.equal(get(dir, rec(19_990).id)?.model, "medgemma");
assert.ok(performance.now() - t1 < 50, "a recent id is found without a full scan");

rmSync(dir, { recursive: true, force: true });
console.log(`ok: ledger (tail reads, chunk boundaries, multi-byte, 20k records: list(5) in ${ms.toFixed(1)}ms)`);
