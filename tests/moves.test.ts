import { describe, expect, it } from "vitest";
import { moveBetween } from "@/lib/moves";
import { useWatch } from "@/lib/watch";

const T = 1_800_000_000_000, MIN = 60_000, DAY = 1440 * MIN;

describe("mosse in Live", () => {
  it("mostra il cambio fra due letture vicine", () => {
    expect(moveBetween({ n: 100, at: T }, { n: 120, at: T + 5 * MIN })).toEqual({ from: 100, to: 120 });
  });
  it("non mostra come appena successo un cambio rispetto a giorni fa, né la prima lettura", () => {
    expect(moveBetween({ n: 45_504, at: T }, { n: 7466, at: T + 9 * DAY })).toBeNull();
    expect(moveBetween(undefined, { n: 7466, at: T })).toBeNull();
    expect(moveBetween({ n: 5, at: T }, { n: 5, at: T + MIN })).toBeNull();
    expect(moveBetween({ n: 5, at: T }, { n: 6, at: T - MIN })).toBeNull(); // una lettura più vecchia arrivata dopo
  });
});

describe("avvisi della Watchlist", () => {
  it("dicono di quando è il numero di partenza se non è recente", () => {
    const check = (age: number) => {
      useWatch.setState({ games: { 1: { name: "Gioco", base: 1000, at: T - age } }, threshold: 25 });
      return useWatch.getState().check([[1, 500]], T).map((a) => a.text);
    };
    expect(check(5 * MIN)).toEqual([expect.stringMatching(/from 1,000 to 500$/)]);
    expect(check(9 * DAY)).toEqual([expect.stringMatching(/from 1,000 9d ago to 500$/)]);
  });
});
