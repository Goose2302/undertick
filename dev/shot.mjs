// Foto delle pagine: node dev/shot.mjs <base> <cartella> "url|nome|larghezza|altezza|full" ...
// Segnala errori in console, errori di pagina e sbordi in orizzontale. Usa playwright e Chrome già presenti sulla macchina.
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(process.env.PLAYWRIGHT_FROM ?? "/opt/node-tools/node_modules/")("playwright");
const [, , base, dir, ...jobs] = process.argv, proxy = process.env.HTTPS_PROXY;
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", proxy: proxy ? { server: proxy, bypass: "127.0.0.1,localhost" } : undefined });
for (const j of jobs) {
  const [url, out, w = "1440", h = "900", full = ""] = j.split("|");
  const c = await b.newContext({ viewport: { width: +w, height: +h } }), p = await c.newPage();
  p.on("console", (m) => { if (m.type() === "error") console.log(out, "console:", m.text().slice(0, 200)); }); p.on("pageerror", (e) => console.log(out, "ERRORE", e.message.slice(0, 200)));
  await p.goto(base + url, { waitUntil: "load" }); await p.waitForTimeout(3500);
  const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (over > 0) console.log(out, "sborda di", over);
  await p.screenshot({ path: `${dir}/${out}.png`, fullPage: !!full }); await c.close();
}
await b.close();
