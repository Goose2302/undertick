import { describe, expect, it } from "vitest";
import { MARKET_GAP, marketLine } from "../src/lib/market.ts";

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
