import type { GenreRow, Overview } from "./types.ts";

/** Una lettura ogni dieci minuti. Oltre questo tempo ne mancano almeno due: Undertick era chiuso. */
export const MARKET_GAP = 30 * 60;

/** La linea dei giocatori totali: si interrompe dove Undertick era chiuso, e dice se l'ultimo punto vale ancora come "adesso". */
export function marketLine(points: Overview["market"], now: number): { data: [ms: number, value: number | null][]; fresh: boolean } {
  const data = points.flatMap((p, i): [number, number | null][] => {
    const before = points[i - 1];
    return [...(before && p.t - before.t > MARKET_GAP ? [[(before.t + 1) * 1000, null] as [number, null]] : []), [p.t * 1000, p.ccu]];
  });
  const last = points.at(-1);
  return { data, fresh: !!last && now / 1000 - last.t <= MARKET_GAP };
}

/** Sotto questa soglia le quote le decidono uno o due giochi: "0%" o "100%" non direbbe niente del genere. */
export const MIN_ACTIVE = 10;
/** Oltre questa quota ai primi tre giochi, "aperto" vorrebbe dire solo che uno dei tre è uscito da poco. */
export const MAX_TOP_SHARE = 50;
/** I generi dove i giochi nuovi trovano davvero pubblico, dal più aperto. */
export function openGenres(rows: readonly GenreRow[]): GenreRow[] {
  return rows.filter((g) => g.playing >= 50_000 && g.newHits >= 3 && g.topShare <= MAX_TOP_SHARE).sort((a, b) => b.newShare - a.newShare);
}
