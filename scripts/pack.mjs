// Prepara una versione da pubblicare: node scripts/pack.mjs <cartella>. Scrive undertick-<versione>.pack e latest.json.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { safe } from "./update.mjs";

const out = process.argv[2]; if (!out) { console.error("Usage: node scripts/pack.mjs <folder>"); process.exit(1); }
const skip = new Set(["node_modules", ".next", ".data", ".git", ".update", ".env", ".env.local", "next-env.d.ts", "tsconfig.tsbuildinfo", "files.json", "dev", ".gitattributes"]);
const walk = (d) => readdirSync(d).sort().flatMap((f) => { if (skip.has(f)) return []; const p = d === "." ? f : `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : [p]; });
const names = walk("."), list = names.filter(safe), odd = names.filter((f) => !safe(f) && !f.endsWith(".bat"));
if (odd.length) { console.error(`These names can't be updated: ${odd.join(", ")}`); process.exit(1); }
writeFileSync("files.json", JSON.stringify(list));
const { version } = JSON.parse(readFileSync("package.json", "utf8"));
const pack = gzipSync(JSON.stringify({ version, files: Object.fromEntries([...list, "files.json"].map((f) => [f, readFileSync(f).toString("base64")])) }), { level: 9 });
mkdirSync(out, { recursive: true });
writeFileSync(path.join(out, `undertick-${version}.pack`), pack);
writeFileSync(path.join(out, "latest.json"), JSON.stringify({ version, file: `undertick-${version}.pack`, sha256: createHash("sha256").update(pack).digest("hex") }));
console.log(`${version}: ${list.length} files, ${(pack.length / 1048576).toFixed(1)} MB`);
