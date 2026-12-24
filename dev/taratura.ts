/**
 * Controlla la curva di src/lib/revenue.ts contro i guadagni che Roblox pubblica per fascia di creator.
 * Uso: NODE_USE_ENV_PROXY=1 node_modules/.bin/tsx dev/taratura.ts
 * Fonte delle fasce: RDC 2026, luglio 2025 - giugno 2026, riportate da techspot.com/news/113855.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { CREATOR_PAYOUT_DAY, earningAtRank, estimateDailyRevenue, medianPrice, RANK_CURVE, underCap, visitsFromPlayers } from "../src/lib/revenue.ts";
import { RobloxSource } from "../src/server/sources/roblox.ts";

type Line = { id: number; c: [number, string, string] | null; g: string | null; g2: string | null; s: [number, number, number][]; ps: [string, number][] | null };
const TOTAL = 1.7e9, TIERS: [string, number, number, number][] = [["creator 1-10", 0, 10, 657e6], ["creator 11-100", 10, 100, 423e6], ["creator 101-1.000", 100, 1000, 320e6]];

const order = (await new RobloxSource().charts()).find((l) => l.id === "top-earning")?.games.map((g) => g.id) ?? [];
if (order.length < 300) throw new Error(`Top Earning incompleta: ${order.length} giochi`);
const rank = new Map(order.map((id, i) => [id, i + 1]));
const games = new Map(["catalog", "extra"].flatMap((f) => gunzipSync(readFileSync(new URL(`../data/${f}.ndjson.gz`, import.meta.url))).toString().trim().split("\n").slice(1)
  .map((l) => JSON.parse(l) as Line)).map((g) => [g.id, g]));
const rows = [...games.values()].map((g) => ({
  creator: g.c ? `${g.c[1]}${g.c[0]}` : `gioco${g.id}`, rank: rank.get(g.id),
  model: estimateDailyRevenue({ visitsDay: visitsFromPlayers(g.s?.at(-1)?.[1] ?? 0), passMedian: medianPrice((g.ps ?? []).map((p) => p[1])), genre: g.g, sub: g.g2 })!.mid,
}));
const tiers = (value: (r: (typeof rows)[number]) => number) => {
  const by = new Map<string, number>();
  for (const r of rows) by.set(r.creator, (by.get(r.creator) ?? 0) + value(r));
  const v = [...by.values()].sort((a, b) => b - a);
  return TIERS.map(([, a, b]) => v.slice(a, b).reduce((x, y) => x + y, 0));
};
const cap = earningAtRank(order.length), old = tiers((r) => r.model), now = tiers((r) => (r.rank ? earningAtRank(r.rank) : underCap(r.model, cap)));
const usd = (n: number) => Math.round(n).toLocaleString("it-IT");
console.log(`${order.length} giochi in classifica, ${order.filter((id) => !games.has(id)).length} fuori dal catalogo. Curva: ${JSON.stringify(RANK_CURVE)}`);
console.table(TIERS.map(([fascia, , , year], i) => ({ fascia, "pubblicato $/giorno": usd((year / TOTAL) * CREATOR_PAYOUT_DAY), "solo visite e prezzi": usd(old[i]!), "con la curva": usd(now[i]!) })));
