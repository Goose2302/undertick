import { describe, expect, it } from "vitest";
import { everyLabel, splitGaps } from "../src/lib/gaps.ts";
import { TF } from "../src/lib/timeframes.ts";

const H = 3_600_000, at = (...hours: number[]) => hours.map((h) => [h * H, h] as [number, number]);

describe("vuoti nei grafici", () => {
  it("lascia intere le letture regolari, anche quelle rare dei giochi piccoli", () => {
    for (const d of [at(0, 1, 2, 3), at(0, 6, 12, 19)]) expect(splitGaps(d, H)).toEqual({ line: d, gaps: [] });
  });
  it("stacca i giorni a Undertick chiuso, anche con due letture sole", () => {
    expect(splitGaps(at(0, 168), 4 * H)).toEqual({ line: [[0, 0], [1, null], [168 * H, 168]], gaps: [[0, 0], [168 * H, 168], [168 * H + 1, null]] });
  });
  it("unisce due vuoti di fila senza tornare indietro nel tempo", () => {
    const { gaps } = splitGaps(at(0, 100, 200), H);
    expect(gaps.map((p) => p[0])).toEqual([0, 100 * H, 200 * H, 200 * H + 1]);
  });
  it("ha un nome per ogni intervallo usato", () => {
    expect([...Object.values(TF).map((t) => t.bucketSec), 604_800].map(everyLabel)).toEqual(["10 minutes", "hour", "4 hours", "day", "day", "day", "week"]);
  });
});
