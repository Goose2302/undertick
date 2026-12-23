import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { confirm, install, newer, pending, recover, rollback, safe } from "../scripts/update.mjs";

const home = process.cwd(), b64 = (s: string) => Buffer.from(s).toString("base64"), read = (f: string) => readFileSync(f, "utf8");
const pack = { version: "2.0.0", files: { "package.json": b64("new"), "scripts/start.mjs": b64("new"), "src/added.ts": b64("new"), "files.json": b64('["package.json","scripts/start.mjs","src/added.ts"]') } };
beforeEach(() => {
  process.chdir(mkdtempSync(path.join(tmpdir(), "ut-")));
  mkdirSync("scripts"); mkdirSync("src");
  for (const f of ["package.json", "scripts/start.mjs", "src/removed.ts", "mine.txt"]) writeFileSync(f, "old");
  writeFileSync("files.json", '["package.json","scripts/start.mjs","src/removed.ts"]');
});
afterEach(() => process.chdir(home));
const isOld = () => { expect([read("package.json"), read("scripts/start.mjs"), read("src/removed.ts"), read("mine.txt")]).toEqual(["old", "old", "old", "old"]); expect(existsSync("src/added.ts")).toBe(false); };

test("installa, toglie i file ritirati e non tocca quelli dell'utente", () => {
  install(pack);
  expect([read("package.json"), read("src/added.ts"), read("mine.txt"), existsSync("src/removed.ts"), pending()]).toEqual(["new", "new", "old", false, true]);
  confirm(); expect([pending(), existsSync(".update/old")]).toEqual([false, false]);
});
test("torna indietro del tutto e ricorda la versione da saltare", () => { install(pack); expect(rollback(true)).toBe(true); isOld(); expect(JSON.parse(read(".update/state.json")).skip).toBe("2.0.0"); });
test("un'interruzione a metà copia si annulla", () => {
  install(pack); const s = JSON.parse(read(".update/state.json"));
  writeFileSync("src/removed.ts", "old"); writeFileSync(".update/state.json", JSON.stringify({ ...s, step: "copying" })); // qualche file nuovo, qualcuno vecchio
  expect(recover()).toBe(true); isOld();
});
test("un'interruzione durante le copie di sicurezza lascia tutto com'era", () => { mkdirSync(".update/old", { recursive: true }); writeFileSync(".update/old/package.json", "tronc"); writeFileSync(".update/state.json", JSON.stringify({ step: "saving", files: ["package.json"], had: ["package.json"] })); expect(recover()).toBe(false); isOld(); });
test("rifiuta percorsi fuori dalla cartella e confronta le versioni", () => {
  for (const f of ["../x", "/etc/x", "a/../../x", "C:\\x", "a\\b", ".env.local", "node_modules/x", ".data/x", "Start Undertick.bat"]) expect(safe(f), f).toBe(false);
  expect(safe("src/app/(app)/games/[id]/page.tsx")).toBe(true);
  expect(() => install({ version: "2.0.0", files: { ...pack.files, "../x": b64("x") } })).toThrow(); isOld();
  expect([newer("0.10.0", "0.9.9"), newer("0.3.0", "0.3.0"), newer("0.3.0", "0.4.0")]).toEqual([true, false, false]);
});
