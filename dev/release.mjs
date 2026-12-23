// Mette una versione nella cartella del ramo main: node dev/release.mjs <checkout di main>
// Da lanciare sul commit da pubblicare, senza modifiche in sospeso. Poi si fa commit e push di main.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { newer } from "../scripts/update.mjs";

const out = path.resolve(process.argv[2] ?? ""), git = (...a) => execFileSync("git", a, { encoding: "utf8" }).trim();
if (!process.argv[2] || !existsSync(path.join(out, "latest.json"))) throw new Error("serve la cartella con il ramo main (contiene latest.json)");
if (git("status", "--porcelain")) throw new Error("ci sono modifiche non salvate: prima il commit");
const { version } = JSON.parse(readFileSync("package.json", "utf8")), last = JSON.parse(readFileSync(path.join(out, "latest.json"), "utf8")).version;
if (!newer(version, last)) throw new Error(`la versione ${version} non è più nuova di ${last}: alzala in package.json`);
for (const f of readdirSync(out)) if (f.endsWith(".pack")) rmSync(path.join(out, f));
execFileSync(process.execPath, ["scripts/pack.mjs", out], { stdio: "inherit" });
git("archive", "--format=zip", "-9", "--prefix=undertick/", "--add-file=files.json", "-o", path.join(out, "undertick.zip"), "HEAD");
console.log(`Pronta la ${version} in ${out}: ora commit e push di main.`);
