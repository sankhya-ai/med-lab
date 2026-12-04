// Rebrands the installed web client as "sankhya medlab": title, favicon, app icons, sidebar logo and wordmark.
// Idempotent. Patches files under dsh/node_modules (reapplied on every launch, undone by reinstalling).
// A custom client build would be the long-term route.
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

for (const [src, dst] of [["logo.png", "medlab-logo.png"], ["favicon.png", "medlab-favicon.png"], ["icon-192.png", "icon-192.png"],
  ["icon-512.png", "icon-512.png"], ["icon-512.png", "icon-maskable-512.png"], ["apple-touch-icon.png", "apple-touch-icon.png"]]) {
  copyFileSync(join(here, "brand", src), join(dist, dst));
}

const mf = join(dist, "manifest.webmanifest");
const m = JSON.parse(readFileSync(mf, "utf8")); m.name = NAME; m.short_name = "medlab"; writeFileSync(mf, JSON.stringify(m, null, 2));

const idx = join(dist, "index.html");
let h = readFileSync(idx, "utf8");
if (!h.includes(MARK)) {
  h = h.replace(/<link rel="icon"[^>]*>\s*/g, "").replace(/<title>[^<]*<\/title>/, `<title>${NAME}</title>`)
    .replace(/(apple-mobile-web-app-title" content=")[^"]*/, "$1medlab")
    .replace("</head>", `${MARK}<link rel="icon" type="image/png" href="./medlab-favicon.png" />
<script>
(() => {
  const NAME = ${JSON.stringify(NAME)};
  const swap = (root) => {
    root.querySelectorAll?.("svg").forEach((s) => {
      const vb = s.getAttribute("viewBox") || "";
      if (vb === "0 0 23.16 17.04") {
        const i = document.createElement("img"); i.src = "./medlab-logo.png"; i.alt = NAME;
        i.style.cssText = "height:24px;width:24px;object-fit:contain"; i.dataset.medlab = "1"; s.replaceWith(i);
      } else if (vb === "26 0 156 24") {
        const t = document.createElement("span"); t.textContent = NAME; t.dataset.medlab = "1";
        t.style.cssText = "font:600 17px system-ui,sans-serif;letter-spacing:.01em;white-space:nowrap"; s.replaceWith(t);
      }
    });
    if (document.title !== NAME) document.title = NAME;
  };
  new MutationObserver(() => swap(document)).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => swap(document));
})();
</script>
</head>`);
  writeFileSync(idx, h);
}
// Hero headline (all locales) and boot-screen wordmark: plain string literals, safe to replace.
const HERO = "Plan, run and review medical research";
const conv = join(dirname(require.resolve("@deepseek-ai/dsh-client-ui-conversation/package.json")), "lib", "client.js");
writeFileSync(conv, readFileSync(conv, "utf8").replace(/("hero\.headline":`)[^`]*(`)/g, `$1${HERO}$2`));
const boot = join(dist, "assets");
for (const f of readdirSync(boot)) {
  if (!/^index-.*\.js$/.test(f)) continue;
  const p = join(boot, f), t = readFileSync(p, "utf8");
  if (t.includes('wordmark,"HARNESS"')) writeFileSync(p, t.replace('wordmark,"HARNESS"', 'wordmark,"medlab"'));
}
console.log(`med-lab brand applied to ${dist}`);
