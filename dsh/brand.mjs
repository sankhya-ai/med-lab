// Rebrands the installed web client as "sankhya medlab": title, favicon, app icons, sidebar logo and wordmark.
// Idempotent. Patches files under dsh/node_modules (reapplied on every launch, undone by reinstalling).
// A custom client build would be the long-term route.
//
// Every patch below is pinned to one client build (@deepseek-ai/dsh 0.2.2-rc.5): a renamed
// asset, a changed minified identifier or a new icon viewBox makes it miss. A miss used to be
// silent, so the app would just launch unbranded. Each patch now reports whether it applied,
// and anything that did not is printed as a warning naming the file and what was looked for.
// MEDLAB_BRAND_STRICT=1 turns those warnings into a non-zero exit, for CI.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "package.json"));
const pkg = require.resolve("@deepseek-ai/dsh-web-frontend/package.json");
const dist = join(dirname(pkg), "dist");
const NAME = "sankhya medlab";
const MARK = "<!-- medlab-brand -->";

const misses = [];
/** Records a patch that found nothing to change, with enough detail to fix it. */
const miss = (what, where, looked) => misses.push({ what, where: where.replace(dirname(dirname(pkg)), "…"), looked });
/**
 * Replaces `pattern` in `text`, recording a miss when it is absent. Absence is tested
 * directly rather than by comparing before and after: re-running on an already-branded
 * build replaces text with itself, which is applied, not missed.
 */
function sub(text, pattern, replacement, what, where) {
  if (typeof pattern !== "string") pattern.lastIndex = 0;
  const present = typeof pattern === "string" ? text.includes(pattern) : pattern.test(text);
  if (typeof pattern !== "string") pattern.lastIndex = 0;
  if (!present) {
    miss(what, where, String(pattern));
    return text;
  }
  return text.replace(pattern, replacement);
}

for (const [src, dst] of [["logo.png", "medlab-logo.png"], ["favicon.png", "medlab-favicon.png"], ["icon-192.png", "icon-192.png"],
  ["icon-512.png", "icon-512.png"], ["icon-512.png", "icon-maskable-512.png"], ["apple-touch-icon.png", "apple-touch-icon.png"]]) {
  copyFileSync(join(here, "brand", src), join(dist, dst));
}

const mf = join(dist, "manifest.webmanifest");
const m = JSON.parse(readFileSync(mf, "utf8")); m.name = NAME; m.short_name = "medlab"; writeFileSync(mf, JSON.stringify(m, null, 2));

const idx = join(dist, "index.html");
let h = readFileSync(idx, "utf8");
if (!h.includes(MARK)) {
  h = sub(h, /<link rel="icon"[^>]*>\s*/g, "", "strip the stock favicon link", idx);
  h = sub(h, /<title>[^<]*<\/title>/, `<title>${NAME}</title>`, "page title", idx);
  h = sub(h, /(apple-mobile-web-app-title" content=")[^"]*/, "$1medlab", "apple web app title", idx);
  h = sub(h, "</head>", `${MARK}<link rel="icon" type="image/png" href="./medlab-favicon.png" />
<script>
(() => {
  const NAME = ${JSON.stringify(NAME)};
  // The sidebar logo and wordmark are inline SVGs identified by viewBox. If a client build
  // changes them these stop matching; the console warning is the only signal, so keep it.
  let swapped = 0;
  const swap = (root) => {
    root.querySelectorAll?.("svg").forEach((s) => {
      const vb = s.getAttribute("viewBox") || "";
      if (vb === "0 0 23.16 17.04") {
        const i = document.createElement("img"); i.src = "./medlab-logo.png"; i.alt = NAME;
        i.style.cssText = "height:24px;width:24px;object-fit:contain"; i.dataset.medlab = "1"; s.replaceWith(i); swapped++;
      } else if (vb === "26 0 156 24") {
        const t = document.createElement("span"); t.textContent = NAME; t.dataset.medlab = "1";
        t.style.cssText = "font:600 17px system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap"; s.replaceWith(t); swapped++;
      }
    });
    if (document.title !== NAME) document.title = NAME;
  };
  new MutationObserver(() => swap(document)).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => {
    swap(document);
    setTimeout(() => { if (!swapped) console.warn("[medlab] logo and wordmark not found: the dsh client build changed, see dsh/brand.mjs"); }, 3000);
  });
})();
</script>
</head>`, "inject the brand script", idx);
  writeFileSync(idx, h);
}

// Hero headline (all locales) and boot-screen wordmark: plain string literals, safe to replace.
const HERO = "Plan, run and review medical research";
const conv = join(dirname(require.resolve("@deepseek-ai/dsh-client-ui-conversation/package.json")), "lib", "client.js");
const convText = readFileSync(conv, "utf8");
writeFileSync(conv, sub(convText, /("hero\.headline":`)[^`]*(`)/g, `$1${HERO}$2`, "hero headline", conv));

const boot = join(dist, "assets");
let bootPatched = false;
for (const f of readdirSync(boot)) {
  if (!/^index-.*\.js$/.test(f)) continue;
  const p = join(boot, f), t = readFileSync(p, "utf8");
  // Already "medlab" from an earlier launch counts as applied, not as a miss.
  if (t.includes('wordmark,"medlab"')) { bootPatched = true; continue; }
  if (t.includes('wordmark,"HARNESS"')) { writeFileSync(p, t.replace('wordmark,"HARNESS"', 'wordmark,"medlab"')); bootPatched = true; }
}
if (!bootPatched) miss("boot wordmark", join(boot, "index-*.js"), 'wordmark,"HARNESS"');

if (!misses.length) {
  console.log(`med-lab brand applied to ${dist}`);
} else {
  console.warn(`med-lab brand: ${misses.length} patch(es) did not apply. The dsh client build has probably changed`);
  console.warn(`(dsh ${require("@deepseek-ai/dsh/package.json").version}); the app will launch partly unbranded. Fix dsh/brand.mjs:`);
  for (const { what, where, looked } of misses) console.warn(`  - ${what}: no match for ${looked} in ${where}`);
  if (process.env.MEDLAB_BRAND_STRICT === "1") process.exit(1);
}
