/**
 * Controlla la curva di src/lib/revenue.ts contro i guadagni che Roblox pubblica per fascia di creator.
 * Uso: NODE_USE_ENV_PROXY=1 node_modules/.bin/tsx dev/taratura.ts
 * Fonte delle fasce: RDC 2026, luglio 2025 - giugno 2026, riportate da techspot.com/news/113855.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { CREATOR_PAYOUT_DAY, earningAtRank, estimateDailyRevenue, medianPrice, RANK_CURVE, ageInDays, earnedSinceRelease, underCap, visitsFromPlayers } from "../src/lib/revenue.ts";
import { RobloxSource } from "../src/server/sources/roblox.ts";

type Line = { id: number; n: string; cr: string | null; c: [number, string, string] | null; g: string | null; g2: string | null; s: [number, number, number][]; ps: [string, number][] | null };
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

// Totali dall'uscita: tutto il catalogo insieme non può superare quanto Roblox ha pagato ai creator (10-K 2021-2025 e terzo trimestre 2026).
const PAID = 72e6 + 112e6 + 329e6 + 538e6 + 624e6 + 741e6 + 923e6 + 1503e6 + 1189e6;
const totals = [...games.values()].flatMap((g) => {
  const s = g.s?.at(-1), r = rank.get(g.id);
  if (!s) return [];
  const visitsDay = visitsFromPlayers(s[1]), base = { passMedian: medianPrice((g.ps ?? []).map((p) => p[1])), genre: g.g, sub: g.g2 };
  const day = r ? earningAtRank(r) : underCap(estimateDailyRevenue({ ...base, visitsDay })!.mid, cap);
  return [{ name: g.n, year: Number(g.cr?.slice(0, 4) ?? 0), ...earnedSinceRelease({ ...base, visits: s[2], visitsDay, ageDays: ageInDays(g.cr), day, ranked: !!r })! }];
}).filter((t) => t.mid > 0).sort((a, b) => b.mid - a.mid);
const usd = (n: number) => Math.round(n).toLocaleString("it-IT");
console.log(`${order.length} giochi in classifica, ${order.filter((id) => !games.has(id)).length} fuori dal catalogo. Curva: ${JSON.stringify(RANK_CURVE)}`);
console.table(TIERS.map(([fascia, , , year], i) => ({ fascia, "pubblicato $/giorno": usd((year / TOTAL) * CREATOR_PAYOUT_DAY), "solo visite e prezzi": usd(old[i]!), "con la curva": usd(now[i]!) })));
const sum = (from: number) => totals.filter((t) => t.year >= from).reduce((n, t) => n + t.mid, 0) / 1e9;
console.log(`Dall'uscita: ${sum(0).toFixed(2)} miliardi nel catalogo, ${(PAID / 1e9).toFixed(2)} pagati da Roblox dal 2018 a settembre 2026. Giochi usciti dal 2025: ${sum(2025).toFixed(2)}, pagati ${((1503e6 + 1189e6) / 1e9).toFixed(2)}.`);
console.table(totals.slice(0, 20).map((t) => ({ gioco: t.name.slice(0, 30), milioni: Math.round(t.mid / 1e6), da: Math.round(t.low / 1e6), a: Math.round(t.high / 1e6) })));
