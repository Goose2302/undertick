import { describe, expect, it } from "vitest";
import { basket, estimateDailyRevenue, fitToRank, formatFactor, medianPrice, purchaseRate, underCap, visitsFromPlayers } from "@/lib/revenue";
const base = { visitsDay: 100_000, passMedian: 199, genre: "RPG", sub: null };
describe("stima della revenue", () => {
  it("applica la formula dichiarata", () => {
    const e = estimateDailyRevenue(base)!;
    expect(e.mid).toBeCloseTo(100_000 * 0.0035 * 199 * 0.7 * 0.0038, 6);
    expect(e.low / e.mid).toBeCloseTo(0.0012 / 0.0035, 6); expect(e.high / e.mid).toBeCloseTo(0.01 / 0.0035, 6);
  });
  it("usa il prezzo vero dei game pass entro 49 e 499, e 199 se non ce ne sono", () => {
    expect([null, 10, 250, 5000].map(basket)).toEqual([199, 49, 250, 499]);
    expect(medianPrice([])).toBeNull(); expect(medianPrice([400, 100, 200])).toBe(200); expect(medianPrice([100, 200])).toBe(150);
  });
  it("corregge per il tipo di gioco", () => {
    expect(formatFactor("Simulation", "Tycoon")).toBe(1.3); expect(formatFactor("Obby & Platformer", null)).toBe(0.7); expect(formatFactor("Shooter", null)).toBe(1);
  });
  it("stima zero per un gioco senza visite e niente per un dato assente", () => {
    expect(estimateDailyRevenue({ ...base, visitsDay: 0 })).toEqual({ low: 0, mid: 0, high: 0 });
    for (const visitsDay of [null, NaN, -1]) expect(estimateDailyRevenue({ ...base, visitsDay })).toBeNull();
  });
  it("rispetta l'ordine vero degli incassi spostando le stime il meno possibile", () => {
    expect(fitToRank([100, 50, 10]).map(Math.round)).toEqual([100, 50, 10]);
    expect(fitToRank([100, 10, 40, 5]).map(Math.round)).toEqual([100, 20, 20, 5]);
    expect(fitToRank([])).toEqual([]);
    const long = fitToRank([9, 80, 70, 5, 60, 50, 4, 30, 20, 25, 3, 10]);
    for (let i = 1; i < long.length; i++) expect(long[i]!).toBeLessThan(long[i - 1]!);
  });
  it("tiene chi è fuori classifica sotto l'ultimo che c'è, senza toccare i piccoli", () => {
    expect(underCap(100, 1000)).toBe(100); expect(underCap(300, 1000)).toBe(300); expect(underCap(1000, 1000)).toBe(650);
    expect(underCap(50_000, 1000)).toBeLessThan(1000); expect(underCap(50_000, 1000)).toBeGreaterThan(underCap(2000, 1000));
  });
  it("cade negli intervalli mensili pubblicati da RoTrack per fascia (dic 2026)", () => {
    for (const [ccu, lo, hi] of [[30, 40, 350], [300, 560, 4600], [3000, 4500, 37_000], [25_000, 34_000, 280_000], [400_000, 520_000, 4_300_000]] as const) {
      const month = estimateDailyRevenue({ ...base, visitsDay: visitsFromPlayers(ccu) })!.mid * 30;
      expect(month).toBeGreaterThan(lo); expect(month).toBeLessThan(hi);
    }
  });
});

describe("acquisti stimati", () => {
  it("rifà a ritroso il calcolo della revenue", () => {
    const r = purchaseRate(estimateDailyRevenue(base), 199, 500)!; // 100.000 visite × 0,35% = 350 acquisti al giorno
    expect(r.mid * 500 * 24).toBeCloseTo(350, 6); expect(r.high * 500 * 24).toBeCloseTo(1000, 6);
  });
  it("non inventa nulla senza giocatori o senza stima", () => {
    expect(purchaseRate(estimateDailyRevenue(base), 199, 0)).toBeNull(); expect(purchaseRate(null, 199, 10)).toBeNull();
  });
});
