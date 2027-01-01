// Avvio con un solo comando, uguale su Windows, macOS e Linux: installa, prepara, apre il browser.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nodeWarning } from "./node.mjs";
import { confirm, pending, recover, rollback, update } from "./update.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const say = (s) => console.log(`\n  ${s}`);
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 9)) { say(`You have Node.js ${process.versions.node}. Version 20.9 or newer is needed: download it from https://nodejs.org`); process.exit(1); }

const run = (cmd, args, opts = {}) => new Promise((ok, no) => {
  const p = spawn(cmd, args, { stdio: "inherit", ...opts });
  p.on("error", no);
  p.on("exit", (c) => (c ? no(new Error(`${path.basename(String(args[0] ?? cmd))} stopped with code ${c}`)) : ok()));
});
const hash = (files) => { const h = createHash("sha256"); for (const f of files) h.update(f).update(readFileSync(f)); return h.digest("hex"); };
const walk = (dir) => readdirSync(dir).sort().flatMap((f) => { const p = path.join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const same = (file, value) => existsSync(file) && readFileSync(file, "utf8") === value;
const open = (url) => {
  const [cmd, args] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => say(`Open ${url} in your browser`)).unref();
};
/** Riparte con i file appena messi sul disco: quelli in memoria sono della versione di prima. */
const again = () => { const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...process.argv.slice(2)], { stdio: "inherit" }); process.exit(r.status ?? 1); };
process.env.NEXT_TELEMETRY_DISABLED = "1";
const quiet = process.argv.includes("--no-open");
const isUs = async (port) => { try { return (await (await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(1500) })).text()).includes("<title>Undertick"); } catch { return false; } };
const free = (port) => new Promise((ok) => { const s = createServer(); s.once("error", () => ok(false)); s.listen(port, "127.0.0.1", () => s.close(() => ok(true))); });

/** Una versione nuova che non parte si toglie da sola, e non viene riproposta. */
const undo = () => { if (!pending() || !rollback(true)) return false; say("The new version did not start here. Going back to the previous one."); again(); return true; };

try {
  let port = 0;
  for (let p = 3000; p < 3011 && !port; p++) {
    if (await free(p)) port = p;
    // Il database locale ammette un solo processo: se Undertick è già aperto, si torna a quello.
    else if (await isUs(p)) { say(`Undertick is already open at http://127.0.0.1:${p}`); if (!quiet) open(`http://127.0.0.1:${p}`); process.exit(0); }
  }
  if (!port) throw new Error("ports 3000 to 3010 are all in use: close some programs and try again");

  if (recover()) { say("The last update was interrupted. Going back to the previous version."); again(); }
  else if (await update(say)) again();
  const deps = hash(["package-lock.json"]), depsMark = "node_modules/.undertick";
  if (!same(depsMark, deps)) {
    say("Installing components. This only happens the first time and takes a few minutes.");
    await run("npm ci --no-audit --no-fund", [], { shell: true }); // su Windows npm è un file .cmd: serve la shell
    writeFileSync(depsMark, deps);
  }
  const next = path.join(root, "node_modules/next/dist/bin/next");
  const code = hash([...walk("src"), ...walk("db"), "next.config.ts", "package-lock.json"]), codeMark = ".next/undertick";
  if (!same(codeMark, code)) {
    say("Preparing the site. This also happens only on the first start.");
    await run(process.execPath, [next, "build"]);
    mkdirSync(".next", { recursive: true });
    writeFileSync(codeMark, code);
  }
  const url = `http://127.0.0.1:${port}`;
  const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", String(port)], { stdio: "inherit" });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { closing = true; server.kill(s); });
  let ready = false, closing = false;
  server.on("exit", (c) => { if (ready || closing || !undo()) process.exit(c ?? 0); });
  for (let i = 0; i < 120 && !(await isUs(port)); i++) await new Promise((r) => setTimeout(r, 500));
  ready = true; confirm();
  say(`Undertick is ready: ${url}`);
  say("Keep this window open: data collection runs as long as it stays open. Close it to stop everything.");
  const old = nodeWarning(process.versions.node); // per ultimo, così resta in vista
  if (old) say(old);
  if (!quiet) open(url);
} catch (e) { undo(); say(`Undertick could not start: ${e.message}`); process.exit(1); }
