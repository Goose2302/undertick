import type { Overview } from "./types.ts";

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
