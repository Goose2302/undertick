// Prepara data/past.ndjson.gz: node_modules/.bin/tsx dev/past.ts <cartella>
// Nella cartella servono tre file scaricati a mano, con licenze che permettono di ripubblicarli (data/README.md):
//   roblox_games_data.csv            kaggle.com/datasets/jansenccruz/roblox-dataset, Apache 2.0
//   top-roblox-games-2026-11-21.json huggingface.co/datasets/hexbuild/roblox-top-games-visuals-2026, CC BY 4.0
//   roblox-top40-price-check.csv     huggingface.co/datasets/sajuworlds/roblox-by-the-numbers, CC BY 4.0
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

const dir = process.argv[2]; if (!dir) { console.error("Uso: tsx dev/past.ts <cartella>"); process.exit(1); }
const text = (f: string) => readFileSync(path.join(dir, f), "utf8").replace(/^\uFEFF/, "");
type Reading = [t: number, players: number | null, visits: number | null, source: string];
const games = new Map<number, Reading[]>();
const add = (id: number, r: Reading) => void (games.get(id) ?? games.set(id, []).get(id)!).push(r);

function csv(s: string): Record<string, string>[] {
  const rows: string[][] = [[""]]; let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!, row = rows.at(-1)!;
    if (quoted) { if (c !== '"') row[row.length - 1] += c; else if (s[i + 1] === '"') { row[row.length - 1] += c; i++; } else quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === ",") row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[row.length - 1] += c;
  }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head!.length).map((r) => Object.fromEntries(head!.map((h, i) => [h, r[i]!])));
}
/** "2.8B+" → 2.800.000.000. Roblox arrotonda per difetto. */
function count(s: string): number {
  const m = /^([\d.,]+)([KMB]?)\+?$/.exec(s.trim()); if (!m) throw new Error(`numero non letto: "${s}"`);
  return Math.round(Number(m[1]!.replaceAll(",", "")) * ({ "": 1, K: 1e3, M: 1e6, B: 1e9 })[m[2] as "" | "K" | "M" | "B"]);
}

// Novembre 2024. Le visite sono arrotondate: fra un giorno e l'altro non direbbero niente, si tiene solo il totale più recente.
const old = new Map<number, Map<number, { p: number; v: number }>>();
for (const r of csv(text("roblox_games_data.csv"))) {
  const id = Number(/universeId=(\d+)/.exec(r.GameLink!)![1]), [, mo, d, y, h, mi] = /^(\d+)\/(\d+)\/(\d+) (\d+):(\d+)/.exec(r.DateFetched!)!.map(Number);
  (old.get(id) ?? old.set(id, new Map()).get(id)!).set(Date.UTC(y!, mo! - 1, d, h, mi) / 1000, { p: count(r.Active!), v: count(r.Visits!) });
}
for (const [id, m] of old) {
  const all = [...m].sort((a, b) => a[0] - b[0]);
  all.forEach(([t, { p, v }], i) => add(id, [t, p, i === all.length - 1 ? v : null, "cruz"]));
}
const hex = JSON.parse(text("top-roblox-games-2026-11-21.json")) as { collectedAt: string; games: { universeId: number; playerCount: number }[] };
for (const g of hex.games) add(g.universeId, [Math.round(Date.parse(hex.collectedAt) / 1000), g.playerCount, null, "rbxgfx"]);

const byPlace = new Map<number, number>();
for (const f of ["catalog", "extra"]) for (const l of gunzipSync(readFileSync(`data/${f}.ndjson.gz`)).toString("utf8").split("\n").slice(1)) if (l) { const g = JSON.parse(l) as { id: number; pl: number | null }; if (g.pl) byPlace.set(g.pl, g.id); }
let lost = 0;
for (const r of csv(text("roblox-top40-price-check.csv"))) {
  const id = byPlace.get(Number(/games\/(\d+)/.exec(r.roblox_url!)?.[1])); if (!id) { lost++; continue; }
  const at = Date.parse(r.snapshot_utc!); if (!at) throw new Error(`data non letta: "${r.snapshot_utc}"`);
  add(id, [Math.round(at / 1000), count(r.players_online_at_snapshot!), count(r.all_time_visits!), "saju"]);
}

const head = { v: 1, sources: {
  cruz: ["Roblox Dataset by Jansen Cruz, Kaggle", "https://www.kaggle.com/datasets/jansenccruz/roblox-dataset"],
  rbxgfx: ["RBXGFX", "https://rbxgfx.com/blog/roblox-top-games-thumbnails-study"],
  saju: ["SajuWorlds Research", "https://sajuworlds.com/research/roblox-by-the-numbers/"],
} };
const lines = [...games].sort((a, b) => a[0] - b[0]).map(([id, r]) => JSON.stringify({ id, r: r.sort((a, b) => a[0] - b[0]) }));
writeFileSync("data/past.ndjson.gz", gzipSync([JSON.stringify(head), ...lines].join("\n") + "\n", { level: 9 }));
const known = new Set(byPlace.values());
console.log(`${games.size} giochi, ${[...games.keys()].filter((id) => known.has(id)).length} nel catalogo, ${[...games.values()].flat().length} letture, ${lost} righe senza gioco`);
