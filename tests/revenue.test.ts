import { describe, expect, it } from "vitest";
import { ageInDays, averageDay, basket, CREATOR_PAYOUT_DAY, earnedSinceRelease, earningAtRank, estimateDailyRevenue, formatFactor, medianPrice, purchaseRate, underCap, visitsFromPlayers } from "@/lib/revenue";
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
  it("dà ai primi in classifica le fasce di guadagno pubblicate da Roblox", () => {
    const sum = (from: number, to: number) => { let t = 0; for (let r = from; r <= to; r++) t += earningAtRank(r); return t / CREATOR_PAYOUT_DAY; };
    // Un creator può avere più giochi: i primi 10 giochi stanno poco sotto la quota dei primi 10 creator (39%).
    expect(sum(1, 10)).toBeGreaterThan(0.33); expect(sum(1, 10)).toBeLessThan(0.39);
    expect(sum(1, 476)).toBeLessThan(0.9); // il resto va ai giochi fuori classifica
    for (let r = 2; r <= 476; r++) expect(earningAtRank(r)).toBeLessThan(earningAtRank(r - 1));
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

describe("guadagno dall'uscita", () => {
  const usual = estimateDailyRevenue({ ...base, visitsDay: 1 })!.mid;
  const game = { ...base, visits: 1_000_000_000, visitsDay: 1_000_000, ageDays: 2000, day: usual * 1_000_000, ranked: false };
  it("per un gioco fuori classifica è la formula applicata a tutte le visite", () => {
    const e = earnedSinceRelease(game)!, plain = estimateDailyRevenue({ ...base, visitsDay: game.visits })!;
    for (const k of ["low", "mid", "high"] as const) expect(e[k] / plain[k]).toBeCloseTo(1, 9);
  });
  it("in classifica conta la cifra della posizione per 12 mesi e una via di mezzo per il resto", () => {
    const e = earnedSinceRelease({ ...game, day: usual * 1_000_000 * 9, ranked: true })!;
    expect(e.recent.usd / (usual * 9 * 365e6)).toBeCloseTo(1, 9); expect(e.before.usd / (usual * 3 * 635e6)).toBeCloseTo(1, 9);
    expect(e.low).toBeLessThan(e.mid / 2); expect(e.high).toBeGreaterThan(e.mid * 2);
  });
  it("non conta mai più visite di quelle vere, né giorni prima dell'uscita", () => {
    expect(earnedSinceRelease({ ...game, visits: 5_000_000 })!.recent.visits).toBe(5_000_000);
    expect(earnedSinceRelease({ ...game, ageDays: 10 })!.recent).toMatchObject({ days: 10, visits: 10_000_000 });
    expect(earnedSinceRelease({ ...game, visits: 0 })).toMatchObject({ low: 0, mid: 0, high: 0 });
  });
  it("fa la media nel tempo: un salto di un giorno pesa poco, uno che dura arriva fino in fondo", () => {
    let a = averageDay(null, 100, 0); expect(a).toEqual({ usd: 100, days: 7 });
    expect(averageDay(a, 200, 0)).toEqual({ usd: 200, days: 7 }); expect(averageDay({ usd: 100, days: 8 }, 200, 0)).toEqual({ usd: 100, days: 8 }); a = averageDay(a, 200, 1); expect(a.usd).toBeCloseTo(112.5, 6);
    expect(averageDay({ usd: 100, days: 7 }, 200, 60).usd).toBe(150); // Undertick chiuso per mesi: la lettura vale 7 giorni
    let fine = averageDay(null, 100, 0); for (let i = 0; i < 288; i++) fine = averageDay(fine, 200, 1 / 288);
    expect(fine.usd).toBeCloseTo(112.5, 6); // leggere più spesso non cambia il peso
    for (let i = 0; i < 400; i++) a = averageDay(a, 200, 1);
    expect(a.days).toBe(90); expect(a.usd).toBeGreaterThan(198);
  });
  it("un gioco oggi vuoto conserva quello che ha guadagnato, senza visite lette non si stima", () => {
    expect(earnedSinceRelease({ ...game, visitsDay: 0, day: 0 })!.mid).toBeCloseTo(usual * 1e9, 3);
    expect(earnedSinceRelease({ ...game, visits: null })).toBeNull(); expect(earnedSinceRelease({ ...game, day: null })).toBeNull();
    expect(ageInDays(null)).toBeNull();
  });
});
