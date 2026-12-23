import { describe, expect, it } from "vitest";
import { fmtCompact, fmtPct, fmtUsd } from "@/lib/format";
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
describe("mappa", () => {
  it("riempie tutta l'area con riquadri proporzionali e senza uscire dai bordi", () => {
    const v = [500, 300, 120, 60, 20, 5, 1], t = treemap(v, 800, 400), tot = v.reduce((a, b) => a + b);
    t.forEach((r, i) => { expect(r.w * r.h).toBeCloseTo((v[i]! / tot) * 320_000, 3); expect(r.x + r.w).toBeLessThanOrEqual(800.001); expect(r.y + r.h).toBeLessThanOrEqual(400.001); });
    for (let a = 0; a < t.length; a++) for (let b = a + 1; b < t.length; b++) { const p = t[a]!, q = t[b]!; expect(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1e-6 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1e-6).toBe(false); }
    expect(treemap([], 10, 10)).toEqual([]);
  });
});
