import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fmtCompact, fmtPct, fmtPeriod, fmtUsd } from "@/lib/format";
import { peaksFile, peaksSchema } from "@/server/ingest/peaks";
import { treemap } from "@/lib/treemap";
describe("formati", () => {
  it("formatta le soglie senza salti", () => {
    expect(fmtCompact(999)).toBe("999"); expect(fmtCompact(1200)).toBe("1.2k"); expect(fmtCompact(999_999)).toBe("1M");
    expect(fmtCompact(null)).toBe("–"); expect(fmtPct(12.34)).toBe("+12.3%"); expect(fmtPct(1900)).toBe("×20");
  });
  it("non finge precisione sotto il dollaro", () => {
    expect([0, 0.4, 1.2, 12_400, null].map(fmtUsd)).toEqual(["$0", "<$1", "$1", "$12.4k", "–"]);
  });
});
describe("picchi storici", () => {
  it("dice il giorno, l'anno o il periodo", () => {
    expect(fmtPeriod("2024-12-31", "2024-12-31")).toBe("Dec 31, 2024"); expect(fmtPeriod("2026-01-01", "2026-12-31")).toBe("during 2026");
    expect(fmtPeriod("2026-08-11", "2026-12-23")).toBe("between Aug 11, 2026 and Dec 23, 2026");
  });
  it("ha per ogni gioco un solo picco, con una fonte e date possibili", () => {
    const { sources, peaks } = peaksSchema.parse(JSON.parse(readFileSync(peaksFile(), "utf8")));
    expect(new Set(peaks.map((k) => k.id)).size).toBe(peaks.length);
    for (const k of peaks) { expect(sources[k.s], k.n).toBeDefined(); expect(k.from >= "2006-01-01" && k.from <= (k.to ?? k.from), k.n).toBe(true); }
  });
});
describe("mappa", () => {
  it("riempie tutta l'area con riquadri proporzionali e senza uscire dai bordi", () => {
    const v = [500, 300, 120, 60, 20, 5, 1], t = treemap(v, 800, 400), tot = v.reduce((a, b) => a + b);
    t.forEach((r, i) => { expect(r.w * r.h).toBeCloseTo((v[i]! / tot) * 320_000, 3); expect(r.x + r.w).toBeLessThanOrEqual(800.001); expect(r.y + r.h).toBeLessThanOrEqual(400.001); });
    for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) { const p = t[a]!, q = t[b]!; expect(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1e-6 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1e-6).toBe(false); }
    expect(treemap([], 10, 10)).toEqual([]);
  });
});
