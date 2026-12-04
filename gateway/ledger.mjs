// Append-only run ledger (results/runs.jsonl), read from the end.
//
// The file format is unchanged: one JSON record per line, oldest first. What changed is the
// read path. Listing recent runs, or fetching one by id, used to read and JSON.parse the
// whole file on every request; now both walk backwards from the tail and stop as soon as
// they have what they need. No index, so nothing can go stale: another process (or a
// restart) can append to the same file and reads stay correct.
import { appendFileSync, closeSync, existsSync, openSync, readSync, statSync } from "node:fs";

const CHUNK = 64 * 1024;
const NL = 0x0a;
const file = (dir) => `${dir}/runs.jsonl`;

// Reads the file backwards in windows of about CHUNK bytes, newest first. Each window holds
// only whole lines: the partial line at a window's start is carried into the next (earlier)
// read and joined there as a Buffer, not a string, so a multi-byte character straddling the
// boundary is still decoded whole. JSON.stringify escapes newlines, so no record contains a
// raw 0x0a and splitting on it is safe.
function* windowsBackward(path) {
  const fd = openSync(path, "r");
  try {
    let pos = statSync(path).size;
    let leftover = Buffer.alloc(0);
    while (pos > 0) {
      const size = Math.min(CHUNK, pos);
      pos -= size;
      const buf = Buffer.allocUnsafe(size);
      readSync(fd, buf, 0, size, pos);
      const data = leftover.length ? Buffer.concat([buf, leftover]) : buf;
      if (pos === 0) {
        if (data.length) yield data; // start of file: nothing earlier, so every line is whole
        return;
      }
      const nl = data.indexOf(NL);
      if (nl === -1) {
        leftover = data; // no line ends in this window yet; widen it
        continue;
      }
      if (data.length > nl + 1) yield data.subarray(nl + 1);
      leftover = data.subarray(0, nl + 1); // tail of a line that began before `pos`
    }
  } finally {
    closeSync(fd);
  }
}

// Whole lines, newest first, as Buffers. Each window begins at a line start.
function* linesBackward(path) {
  for (const win of windowsBackward(path)) {
    let end = win.length;
    for (let i = win.length - 1; i >= 0; i--) {
      if (win[i] !== NL) continue;
      if (end > i + 1) yield win.subarray(i + 1, end);
      end = i;
    }
    if (end > 0) yield win.subarray(0, end);
  }
}

export function append(dir, record) {
  appendFileSync(file(dir), JSON.stringify(record) + "\n");
}

/** The n most recent records, newest first. Reads only as far back as it needs to. */
export function list(dir, n) {
  const path = file(dir);
  if (n <= 0 || !existsSync(path)) return [];
  const out = [];
  for (const line of linesBackward(path)) {
    out.push(JSON.parse(line.toString("utf8")));
    if (out.length >= n) break;
  }
  return out;
}

/**
 * One record by id, or null. The id is searched for once per 64 KB window rather than once
 * per line, so even a miss is a byte scan and never 20 000 JSON.parse calls.
 */
export function get(dir, id) {
  const path = file(dir);
  if (!existsSync(path)) return null;
  const needle = Buffer.from(`"id":"${id}"`);
  for (const win of windowsBackward(path)) {
    let at = win.lastIndexOf(needle);
    while (at !== -1) {
      const start = win.lastIndexOf(NL, at) + 1; // -1 + 1 = 0: the window's first line
      let stop = win.indexOf(NL, at);
      if (stop === -1) stop = win.length;
      const record = JSON.parse(win.subarray(start, stop).toString("utf8"));
      if (record.id === id) return record;
      at = at === 0 ? -1 : win.lastIndexOf(needle, at - 1);
    }
  }
  return null;
}
