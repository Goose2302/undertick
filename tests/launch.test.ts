import { expect, test } from "vitest";
import { bench, benchCurve, launchAge, LAUNCH_DAYS, MIN_PEERS, paces, standing, stepOf, verdict, visitsAt, type Start } from "@/lib/launch";
/** 21 successi di 20 giorni, da 1 a 21 milioni di visite. */
const hits: Start[] = Array.from({ length: 21 }, (_, i) => ({ id: i + 1, age: 20, visits: (i + 1) * 1e6 }));

test("la fascia è la metà centrale dei successi della stessa età, e manca quando sono pochi", () => {
  expect(bench(hits, 20)).toEqual({ n: 21, low: 6e6, mid: 11e6, high: 16e6 });
  expect(bench(hits, 27)).not.toBeNull(); expect(bench(hits, 27.1)).toBeNull(); expect(bench(hits, 14.8)).toBeNull();
  expect(bench(hits.slice(0, MIN_PEERS - 1), 20)).toBeNull(); expect(bench([], 20)).toBeNull();
  expect(bench(hits.slice(0, 10), 20)!.mid).toBe(5.5e6);
  const c = benchCurve(hits); expect([c[0]!.day, c.at(-1)!.day]).toEqual([15, 27]); expect(benchCurve([])).toEqual([]);
});
test("la posizione non conta il gioco stesso e dice quanti giochi simili sono successi", () => {
  const rest = [...Array.from({ length: 30 }, () => [20, 11e6] as [number, number]), [80, 11e6] as [number, number], [20, 200_000] as [number, number]];
  const s = standing(hits, rest, 20, 11e6)!;
  expect(s.ahead).toBeCloseTo(1000 / 21); expect(s.similar).toEqual({ games: 39, hits: 9 }); // da 7,3 a 16,5 milioni: 8-16
  const me = standing(hits, rest, 20, 11e6, 11)!; expect(me.n).toBe(20); expect(me.ahead).toBe(50); expect(me.similar).toEqual({ games: 38, hits: 8 });
  expect(standing(hits, rest, 20, 0)!.ahead).toBe(0); expect(standing(hits, rest, 20, 1e9)!.ahead).toBe(100);
  expect(standing(hits, rest, 60, 1e6)).toBeNull();
});
test("sotto 100.000 visite o con pochi giochi non si dà una quota di successi", () => {
  const low = Array.from({ length: 50 }, () => [20, 140_000] as [number, number]);
  expect(standing(hits, low, 20, 149_000)!.similar).toBeNull(); expect(standing(hits, low, 20, 151_000)!.similar).toEqual({ games: 50, hits: 0 });
  expect(standing(hits, [], 20, 11e6)!.similar).toBeNull();
});
test("il giudizio segue la fascia", () => {
  const b = { n: 20, low: 3e6, mid: 6e6, high: 9e6 };
  expect([9e6, 6e6, 3e6, 1e6, 9e5].map((v) => verdict(v, b))).toEqual(["Faster start than most hits", "On the pace of a hit, upper half", "On the pace of a hit, lower half", "Slower start than most hits", "Far behind the usual hit"]);
});
test("il cursore va da 1.000 a 100 milioni e torna allo stesso passo", () => {
  expect([visitsAt(0), visitsAt(20), visitsAt(50), visitsAt(100)]).toEqual([1000, 10_000, 320_000, 1e8]);
  for (let i = 0; i <= 100; i++) expect(stepOf(visitsAt(i))).toBe(i);
  expect([stepOf(0), stepOf(5e9)]).toEqual([0, 100]);
});
test("l'età è quella all'ultima lettura e vale solo nei primi 90 giorni", () => {
  const g = (d: number) => ({ createdAt: "2026-01-01T00:00:00Z", lastSyncAt: new Date(Date.UTC(2026, 0, 1 + d)).toISOString(), visits: 5 });
  expect(launchAge(g(10))).toBe(10); expect(launchAge(g(LAUNCH_DAYS))).toBe(90); expect(launchAge(g(91))).toBeNull(); expect(launchAge(g(0))).toBeNull();
  expect(launchAge({ ...g(10), visits: null })).toBeNull(); expect(launchAge({ ...g(10), createdAt: null })).toBeNull(); expect(launchAge({ ...g(10), lastSyncAt: null })).toBeNull();
});
test("il ritmo di ogni gioco è quello di `bench` senza il gioco stesso", () => {
  const many: Start[] = Array.from({ length: 60 }, (_, i) => ({ id: i, age: 1 + (i * 37) % 90, visits: ((i * 7919) % 101 + 1) * 1e5 }));
  const slow = many.map((g) => { const b = bench(many.filter((x) => x.id !== g.id), g.age); return b && g.visits / b.mid; });
  expect(paces(many, many)).toEqual(slow); expect(slow).toContain(null); expect(slow.some((v) => v !== null)).toBe(true);
});
