/**
 * Punteggio di successo, da 0 a 100: quanto un gioco sta andando bene adesso rispetto agli altri giochi con almeno
 * MIN_PLAYERS giocatori. È una nostra stima, non un dato di Roblox e non una previsione.
 * Ogni parte è una posizione in classifica (0 = ultimo, 100 = primo), così un solo numero enorme non decide tutto.
 */
import { fmtCompact, fmtPct } from "./format.ts";

export const MIN_PLAYERS = 1000;
/** Un gioco nuovo conta come partito da questo numero di visite: sotto, nel catalogo ne mancano troppi per calcolare una percentuale. */
export const STARTED_VISITS = 100_000;
/**
 * Quanto è raro il successo partendo da zero, misurato una volta. Il 24/12/2026 abbiamo letto 6.350 universe ID a caso fra quelli creati negli ultimi 90 giorni
 * (10768128625–10789890282, 21,8 milioni, quasi tutti esistenti): 62 avevano almeno 100 visite, cioè circa 212.000 in tutto. In catalogo quelli usciti nello stesso periodo con almeno 1.000 giocatori erano 1.172: 1 su 180, con un margine di circa un quarto.
 */
export const FROM_ZERO = { oneIn: 200, visits: 100, checked: 6350, on: "Dec 24, 2026" };
/** Sotto questo numero di giochi partiti la percentuale di un tema non si mostra. */
export const MIN_STARTED = 30;
/** Giochi con almeno 1.000 giocatori che servono a un tema per entrare in classifica. */
export const MIN_THEME_GAMES = 10;
/** Giochi con la crescita nota che servono per dire se un tema cresce. */
export const MIN_KNOWN_GROWTH = 5;
/** Parti del voto di un tema, ognuna una posizione fra i temi. La percentuale di successo vale solo quando si conosce. */
export const THEME_PARTS = { growth: 40, hits: 30, rate: 30 } as const;
/** Voti dei temi da 0 a 100, nello stesso ordine: chi cresce più degli altri, chi ha più successi nuovi e chi li ottiene più spesso. */
export function themeScores(rows: Record<keyof typeof THEME_PARTS, number | null>[]): number[] {
  const place = (key: keyof typeof THEME_PARTS, v: number) => { const all = rows.flatMap((r) => r[key] ?? []); return all.length < 2 ? 50 : 100 * (all.filter((x) => x < v).length + (all.filter((x) => x === v).length - 1) / 2) / (all.length - 1); };
  return rows.map((r) => {
    let sum = 0, weight = 0;
    for (const key of ["growth", "hits", "rate"] as const) { const v = r[key]; if (v !== null) { sum += place(key, v) * THEME_PARTS[key]; weight += THEME_PARTS[key]; } }
    return weight ? Math.round(sum / weight) : 0;
  });
}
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
