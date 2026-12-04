// brand.mjs patches an installed dsh client build. Its patches are pinned to one build, so
// the thing worth testing is that a build it does NOT fit is reported instead of ignored.
// Runs it against a fake installed tree in a temp dir; the real client is never touched.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const INDEX_HTML = `<!doctype html><html><head>
<link rel="icon" href="./stock.png" />
<title>DeepSeek Harness</title>
<meta name="apple-mobile-web-app-title" content="Harness" />
</head><body></body></html>`;

/** Lays out just enough of an installed client for brand.mjs to patch. */
function fakeClient({ indexHtml = INDEX_HTML, hero = true, wordmark = 'wordmark,"HARNESS"' } = {}) {
  const root = mkdtempSync(join(tmpdir(), "medlab-brand-"));
  const dsh = join(root, "dsh");
  mkdirSync(dsh, { recursive: true });
  writeFileSync(join(dsh, "package.json"), JSON.stringify({ name: "fake", private: true, type: "module" }));
  cpSync(join(here, "..", "dsh", "brand.mjs"), join(dsh, "brand.mjs"));
  cpSync(join(here, "..", "dsh", "brand"), join(dsh, "brand"), { recursive: true });

  const mod = (name, files) => {
    const dir = join(dsh, "node_modules", "@deepseek-ai", name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: `@deepseek-ai/${name}`, version: "0.2.2-rc.5" }));
    for (const [rel, body] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, rel)), { recursive: true });
      writeFileSync(join(dir, rel), body);
    }
    return dir;
  };
  mod("dsh", {});
  const frontend = mod("dsh-web-frontend", {
    "dist/index.html": indexHtml,
    "dist/manifest.webmanifest": JSON.stringify({ name: "Harness", short_name: "harness" }),
    "dist/assets/index-abc123.js": `const x=1;hero(wordmark,${wordmark.split(",")[1]});`.replace("wordmark,", "wordmark,"),
  });
  writeFileSync(join(frontend, "dist", "assets", "index-abc123.js"), `const a=1;render(${wordmark});`);
  mod("dsh-client-ui-conversation", {
    "lib/client.js": hero ? 'const L={"hero.headline":`Ask anything`,"other":`x`};' : "const L={};",
  });
  return { root, dsh, dist: join(frontend, "dist"), conv: join(frontend, "..", "dsh-client-ui-conversation", "lib", "client.js") };
}

// Warnings go to stderr, the success line to stdout: the test reads both.
const run = (dsh, env = {}) => {
  const r = spawnSync(process.execPath, [join(dsh, "brand.mjs")], { env: { ...process.env, ...env }, encoding: "utf8" });
  if (r.error) throw r.error;
  return { code: r.status, out: r.stdout + r.stderr };
};

// 1. A build it fits: everything applies, nothing is warned about.
{
  const c = fakeClient();
  const r = run(c.dsh);
  const all = r.out;
  assert.equal(r.code, 0, all);
  assert.match(all, /brand applied/);
  assert.doesNotMatch(all, /did not apply/);
  const html = readFileSync(join(c.dist, "index.html"), "utf8");
  assert.match(html, /<title>sankhya medlab<\/title>/);
  assert.match(html, /medlab-brand/);
  assert.doesNotMatch(html, /stock\.png/);
  assert.match(readFileSync(c.conv, "utf8"), /"hero\.headline":`Plan, run and review medical research`/);
  assert.match(readFileSync(join(c.dist, "assets", "index-abc123.js"), "utf8"), /wordmark,"medlab"/);
  assert.equal(JSON.parse(readFileSync(join(c.dist, "manifest.webmanifest"), "utf8")).name, "sankhya medlab");
  // Idempotent: a second launch neither double-patches nor reports a miss.
  const again = run(c.dsh);
  assert.equal(again.code, 0);
  assert.doesNotMatch(again.out, /did not apply/, "already-branded build is not a miss");
  assert.equal((readFileSync(join(c.dist, "index.html"), "utf8").match(/medlab-brand/g) ?? []).length, 1);
  rmSync(c.root, { recursive: true, force: true });
}

// 2. A build whose boot wordmark was renamed: reported, and named.
{
  const c = fakeClient({ wordmark: 'wordmark,"DSH"' });
  const r = run(c.dsh);
  assert.match(r.out, /did not apply/);
  assert.match(r.out, /boot wordmark/);
  assert.match(r.out, /index-\*\.js/);
  assert.equal(r.code, 0, "a miss warns but still launches");
  assert.equal(run(c.dsh, { MEDLAB_BRAND_STRICT: "1" }).code, 1, "strict mode fails instead");
  rmSync(c.root, { recursive: true, force: true });
}

// 3. A build with no <title> and no hero string: both reported.
{
  const c = fakeClient({ indexHtml: "<!doctype html><html><head></head><body></body></html>", hero: false });
  const r = run(c.dsh);
  assert.match(r.out, /page title/);
  assert.match(r.out, /hero headline/);
  assert.match(r.out, /strip the stock favicon link/);
  rmSync(c.root, { recursive: true, force: true });
}

console.log("ok: brand patches (fitting build, idempotent, 3 kinds of miss reported, strict mode)");
