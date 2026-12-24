/**
 * Punteggio di successo, da 0 a 100: quanto un gioco sta andando bene adesso rispetto agli altri giochi con almeno
 * MIN_PLAYERS giocatori. È una nostra stima, non un dato di Roblox e non una previsione.
 * Ogni parte è una posizione in classifica (0 = ultimo, 100 = primo), così un solo numero enorme non decide tutto.
 */
import { fmtCompact, fmtPct } from "./format.ts";

export const MIN_PLAYERS = 1000;
export const PARTS = [
  { key: "growth", label: "Growth", weight: 35, hint: "Change in players over 24 hours, or since the first reading" },
  { key: "age", label: "Players for its age", weight: 25, hint: "Players now, compared with games released in the same period" },
  { key: "likes", label: "Likes", weight: 15, hint: "Share of positive votes. With few votes it moves toward the average" },
  { key: "revenue", label: "Est. revenue", weight: 15, hint: "Our estimate per day" },
  { key: "visits", label: "Visits per day", weight: 10, hint: "Visits gained per day" },
] as const;
export type PartKey = (typeof PARTS)[number]["key"];
export type Parts = Record<PartKey, number | null>;

/** Una parte che manca non vale zero: il suo peso passa alle altre. Senza crescita il voto è provvisorio. */
export function successScore(p: Parts): { score: number; provisional: boolean } {
  let sum = 0, weight = 0;
  for (const { key, weight: w } of PARTS) { const v = p[key]; if (v !== null) { sum += Math.min(100, Math.max(0, v)) * w; weight += w; } }
  return { score: weight ? Math.round(sum / weight) : 0, provisional: p.growth === null };
}

/** Il perché del voto con i numeri del gioco: la crescita se conta, poi il punto più forte, e infine ciò che frena di più. */
export function reasons(p: Parts, g: { delta: number | null; like: number | null; visitsDay: number | null }): { good: string[]; bad: string | null } {
  const of = (v: number) => Math.min(99, Math.floor(v));
  const good: Record<PartKey, () => string> = {
    growth: () => `players ${fmtPct(g.delta)}`, age: () => `bigger than ${of(p.age!)}% of games its age`, likes: () => `${Math.round(g.like ?? 0)}% likes`,
    revenue: () => `earns more than ${of(p.revenue!)}%, by our estimate`, visits: () => `${fmtCompact(g.visitsDay)} visits a day`,
  };
  const bad: Record<PartKey, () => string> = {
    growth: () => (g.delta !== null && g.delta < 0 ? `players ${fmtPct(g.delta)}` : "slower growth than most"), age: () => "small for its age", likes: () => `only ${Math.round(g.like ?? 0)}% likes`,
    revenue: () => "low estimated revenue", visits: () => "few visits a day",
  };
  const known = PARTS.flatMap(({ key }) => (p[key] === null ? [] : [{ key, v: p[key]! }]));
  const strong = known.filter((x) => x.v >= 70).sort((a, b) => Number(b.key === "growth") - Number(a.key === "growth") || b.v - a.v).slice(0, 2);
  const weak = known.filter((x) => x.v <= 40).sort((a, b) => a.v - b.v)[0];
  return { good: strong.map((x) => good[x.key]()), bad: weak ? bad[weak.key]() : null };
}
