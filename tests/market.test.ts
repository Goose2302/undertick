import { describe, expect, it } from "vitest";
import { currentPlayers, orderByPlayers, type Tick } from "../src/lib/live-store.ts";
import { MARKET_GAP, marketLine, openGenres } from "../src/lib/market.ts";
import type { ExplorerRow, GenreRow } from "../src/lib/types.ts";

const p = (t: number, ccu: number) => ({ t, ccu, games: 1 });

describe("linea dei giocatori totali", () => {
  it("unisce le letture vicine e si interrompe dove Undertick era chiuso", () => {
    const { data } = marketLine([p(0, 1), p(600, 2), p(200_000, 3)], 0);
    expect(data).toEqual([[0, 1], [600_000, 2], [601_000, null], [200_000_000, 3]]);
  });
  it("chiama adesso solo una lettura recente", () => {
    expect(marketLine([p(1000, 5)], (1000 + MARKET_GAP) * 1000).fresh).toBe(true);
    expect(marketLine([p(1000, 5)], (1001 + MARKET_GAP) * 1000).fresh).toBe(false);
    expect(marketLine([], 0)).toEqual({ data: [], fresh: false });
  });
});

describe("generi aperti ai giochi nuovi", () => {
  const g = (name: string, newShare: number, topShare: number, playing = 100_000, newHits = 5) => ({ name, newShare, topShare, playing, newHits }) as GenreRow;
  it("scarta chi deve la quota a tre giochi soltanto, i generi piccoli e quelli senza successi nuovi", () => {
    expect(openGenres([g("B", 60, 20), g("Uno solo", 99, 97), g("A", 80, 50), g("Piccolo", 90, 10, 1000), g("Fermo", 90, 10, 100_000, 2)]).map((x) => x.name)).toEqual(["A", "B"]);
  });
});

describe("ordine per giocatori fra due letture della lista", () => {
  const at = "2026-12-27T05:00:00.000Z", r = (id: number, playing: number | null) => ({ id, playing, lastSyncAt: at }) as ExplorerRow;
  const tick = (playing: number, ms: number): Tick => ({ playing, dir: 0, at: Date.parse(at) + ms }), rows = [r(1, 300), r(2, 200), r(3, 200), r(4, null)];
  it("segue i numeri live più recenti e ignora quelli vecchi", () => {
    expect(currentPlayers(rows[0]!, tick(5, -1))).toBe(300); expect(currentPlayers(rows[0]!, tick(5, 1))).toBe(5);
    expect(orderByPlayers(rows, {}, "desc")).toEqual([1, 2, 3, 4]);
    expect(orderByPlayers(rows, { 3: tick(900, 1), 1: tick(1, -1) }, "desc")).toEqual([3, 1, 2, 4]);
    expect(orderByPlayers(rows, { 3: tick(900, 1) }, "asc")).toEqual([2, 1, 3, 4]);
  });
});
