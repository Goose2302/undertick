import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fmtCompact, fmtPct, fmtPeriod, fmtUsd } from "@/lib/format";
import { peaksFile, peaksSchema } from "@/server/ingest/peaks";
import { gunzipSync } from "node:zlib";
import { pastVisits, visitsPerBucket } from "@/lib/past";
import { pastFile, pastGame, pastHead } from "@/server/ingest/past";
import { treemap } from "@/lib/treemap";
describe("formati", () => {
  it("formatta le soglie senza salti", () => {
    expect(fmtCompact(999)).toBe("999"); expect(fmtCompact(1200)).toBe("1.2k"); expect(fmtCompact(999_999)).toBe("1M");
    expect(fmtCompact(null)).toBe("–"); expect(fmtPct(12.34)).toBe("+12.3%"); expect(fmtPct(1900)).toBe("×20");
    expect([-0.04, 0.04, 0, -0.05].map(fmtPct)).toEqual(["under 0.1%", "under 0.1%", "0%", "-0.1%"]);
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
describe("letture vecchie", () => {
  it("hanno una fonte, date possibili e visite che non scendono", () => {
    const [head, ...games] = gunzipSync(readFileSync(pastFile())).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as unknown);
    const { sources } = pastHead.parse(head), ids = new Set<number>();
    for (const x of games) {
      const g = pastGame.parse(x); expect(ids.has(g.id)).toBe(false); ids.add(g.id);
      let v = 0; for (const r of g.r) { expect(sources[r[3]]).toBeDefined(); expect(r[0] > 1_136_073_600 && r[0] < 1_798_000_000, String(g.id)).toBe(true); if (r[2] !== null) { expect(r[2], String(g.id)).toBeGreaterThanOrEqual(v); v = r[2]; } }
    }
    expect(ids.size).toBeGreaterThan(1000);
  });
  it("salta i totali che scendono e i tratti quasi tutti fuori dal periodo", () => {
    const D = 86_400, t = (d: number, visits: number) => ({ t: d * D, visits, source: null, url: null });
    expect(pastVisits([t(0, 0), t(10, 1000), t(12, 900), t(20, 3000)], 0).map((s) => [s.from / D, s.to / D, s.perDay])).toEqual([[0, 10, 100], [10, 20, 200]]);
    expect(pastVisits([t(0, 0), t(10, 1000)], 6 * D)).toEqual([]); expect(pastVisits([t(0, 0), t(10, 1000)], 5 * D)[0]!.from).toBe(5 * D);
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

describe("visite per intervallo", () => {
  const D = 86_400, of = (rows: [number, number | null][]) => visitsPerBucket(rows.map(([d, total]) => ({ seen: d * D, total })), D);
  it("con letture regolari conta le visite vere", () => expect(of([[1, 100], [2, 160], [3, 200]])).toEqual([{ visits: null, average: false }, { visits: 60, average: false }, { visits: 40, average: false }]));
  it("dopo giorni senza letture dà la media, non la somma", () => expect(of([[1, 0], [5, 400], [6, 510]]).map((p) => [p.visits, p.average])).toEqual([[null, false], [100, true], [110, false]]));
  it("non gonfia un intervallo appena iniziato e non scende sotto zero", () => {
    expect(of([[1, 0], [1.25, 30]])[1]).toEqual({ visits: 30, average: false }); expect(of([[1, 50], [2, 40]])[1]!.visits).toBe(0);
    expect(of([[1, 10], [2, null], [3, 30]])[2]).toEqual({ visits: 10, average: true });
  });
});
