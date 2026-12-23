// Aggiornamento all'avvio. Il pacchetto è un JSON compresso { versione, file } descritto da latest.json.
// Regole: si tocca solo ciò che il pacchetto elenca, i dati stanno altrove, e a ogni passo si può tornare indietro.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const DIR = ".update", STATE = `${DIR}/state.json`, LIST = "files.json", MAX = 80 * 1024 * 1024;
const json = (file, none) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return none; } };
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const parts = (v) => String(v).split(".").map(Number);
export const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
/** Solo percorsi relativi dentro la cartella del programma. Il file .bat resta fuori: Windows lo legge mentre gira. */
export const safe = (f) => typeof f === "string" && /^[\w.()[\] /-]+$/.test(f) && !path.posix.isAbsolute(f) && path.posix.normalize(f) === f && !f.split("/").some((p) => p === ".." || p === "node_modules" || p === ".data" || p === ".update" || p === ".next" || p === ".git" || p.startsWith(".env.local") || p === ".env") && !f.toLowerCase().endsWith(".bat");

const save = (s) => { const tmp = `${STATE}.tmp`; writeFileSync(tmp, JSON.stringify(s)); renameSync(tmp, STATE); };
const put = (from, to) => { mkdirSync(path.dirname(to), { recursive: true }); renameSync(from, to); };
const drop = () => { for (const d of ["new", "old"]) rmSync(`${DIR}/${d}`, { recursive: true, force: true }); };

/** Rimette la versione di prima. Si può ripetere: ogni file torna indietro una volta sola. */
export function rollback(skip = false) {
  const s = json(STATE, {});
  if (!s.files) return false;
  for (const f of s.files) { const old = `${DIR}/old/${f}`; if (existsSync(old)) put(old, f); else if (!s.had.includes(f)) rmSync(f, { force: true }); }
  drop(); save({ skip: skip ? s.version : s.skip });
  return true;
}
/** Un'installazione interrotta a metà (finestra chiusa, corrente) si annulla al riavvio e poi si riprova. */
export function recover() {
  const s = json(STATE, {});
  if (s.step === "copying") return rollback();
  if (s.step === "saving") { drop(); save({ skip: s.skip }); } // le copie erano a metà, ma i file veri sono intatti
  return false;
}
export const pending = () => json(STATE, {}).step === "installed";
export function confirm() { if (pending()) { drop(); save({}); } }

export function install(pack) {
  const files = Object.keys(pack.files), bad = files.find((f) => !safe(f));
  if (bad !== undefined || !files.includes("package.json") || !files.includes("scripts/start.mjs")) throw new Error("the update is not valid");
  const gone = (json(LIST, []) ?? []).filter((f) => safe(f) && !files.includes(f) && f !== LIST), all = [...files, ...gone].sort((a, b) => Number(a.startsWith("scripts/")) - Number(b.startsWith("scripts/")));
  drop(); mkdirSync(DIR, { recursive: true });
  for (const f of files) { const to = `${DIR}/new/${f}`; mkdirSync(path.dirname(to), { recursive: true }); writeFileSync(to, Buffer.from(pack.files[f], "base64")); }
  const state = { version: pack.version, files: all, had: all.filter((f) => existsSync(f)), skip: json(STATE, {}).skip };
  save({ ...state, step: "saving" });
  for (const f of state.had) { const to = `${DIR}/old/${f}`; mkdirSync(path.dirname(to), { recursive: true }); copyFileSync(f, to); }
  save({ ...state, step: "copying" });
  for (const f of all) { if (files.includes(f)) put(`${DIR}/new/${f}`, f); else rmSync(f, { force: true }); }
  save({ ...state, step: "installed" });
}

/** Restituisce la nuova versione installata, o null. Senza internet si parte con quella che c'è. */
export async function update(say) {
  const pkg = json("package.json", {}), url = process.env.UNDERTICK_UPDATES ?? pkg.undertick?.updates;
  if (!url || pending() || existsSync(".git")) return null;
  try {
    const get = async (u, ms) => { const r = await fetch(u, { signal: AbortSignal.timeout(ms), headers: { "user-agent": `undertick/${pkg.version}` } }); if (!r.ok) throw new Error(`the update page answered ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
    const last = JSON.parse((await get(url, 6000)).toString("utf8"));
    if (!/^\d+\.\d+\.\d+$/.test(last.version) || !newer(last.version, pkg.version) || json(STATE, {}).skip === last.version) return null;
    say(`Version ${last.version} is out. Updating, your data stays where it is.`);
    const raw = await get(new URL(last.file, url), 180_000);
    if (raw.length > MAX || sha(raw) !== last.sha256) throw new Error("the download is damaged");
    const pack = JSON.parse(gunzipSync(raw, { maxOutputLength: MAX * 4 }).toString("utf8"));
    if (pack.version !== last.version) throw new Error("the update is not valid");
    install(pack);
    return last.version;
  } catch (e) { recover(); say(`Could not update now (${e.name === "TimeoutError" ? "no answer" : e.cause?.code ?? e.message}). Starting the version you have.`); return null; }
}
