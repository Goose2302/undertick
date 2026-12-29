import { expect, test } from "vitest";
import { AGES, ALIVE, GROWN, lasting, lifeCurve, MIN_LIFE, pool, REACHES, shareOf, tendedBySize, themeLives, type LifeCell } from "@/lib/lifespan";
import { MIN_WORD_GAMES } from "@/lib/names";

// Sottogenere 0: 100 giochi di 1–2 anni, 50 vivi. Sottogenere 1: 100, 5 vivi. Senza sottogenere: 800, 145 vivi. In tutto 1.000 e 200.
const cells: LifeCell[] = [
  [0, 4, 0, 2, 1, 30], [0, 4, 2, 3, 1, 20], [0, 4, 0, 0, 0, 50], [0, 1, 1, 3, 1, 9],
  [1, 4, 0, 2, 0, 3], [1, 5, 1, 2, 1, 2], [1, 5, 0, 1, 0, 95],
  [2, 4, 0, 3, 1, MIN_LIFE - 1], [-1, 5, 0, 2, 0, 116], [-1, 5, 0, 0, 0, 655]];
const rule = { reach: 0, alive: 1 };

test("conta per età chi ha superato le visite e chi ha ancora giocatori", () => {
  const c = lifeCurve(cells, 0, rule); expect(c).toHaveLength(AGES.length);
  expect(c[4]).toEqual({ games: 100, alive: 50 }); expect(c[1]).toEqual({ games: 9, alive: 9 }); expect(c[7]).toEqual({ games: 0, alive: 0 }); expect(shareOf(c[7]!)).toBe(0);
  expect(lifeCurve(cells, 0, { reach: 2, alive: 1 })[4]).toEqual({ games: 20, alive: 20 }); // solo oltre 10 milioni
  expect(lifeCurve(cells, 0, { reach: 0, alive: 2 })[4]).toEqual({ games: 100, alive: 20 }); // solo da 1.000 giocatori
  expect(lifeCurve(cells, 1, { reach: 0, alive: 0 })[5]).toEqual({ games: 97, alive: 97 });
});
test("tutti i giochi comprende anche quelli senza sottogenere", () => {
  expect(pool(lifeCurve(cells, null, rule), GROWN)).toEqual({ games: 1000, alive: 200 });
});
test("ordina i sottogeneri per durata e colora solo gli scarti netti", () => {
  const l = themeLives(cells, 3, rule); expect(l.map((x) => [x.theme, x.side])).toEqual([[0, "more"], [1, "fewer"]]); // il terzo ha un gioco di troppo poco
  expect(l[0]).toMatchObject({ grown: { games: 100, alive: 50 }, young: { games: 9, alive: 9 } });
  expect(lasting({ games: 40, alive: 10 }, { games: 1000, alive: 200 })).toBe("usual"); expect(lasting({ games: 40, alive: 10 }, { games: 0, alive: 0 })).toBeNull(); expect(themeLives([], 0, rule)).toEqual([]);
  expect(MIN_LIFE).toBe(MIN_WORD_GAMES);
});
test("gli aggiornamenti riguardano solo i giochi con più di un anno", () => {
  expect(tendedBySize(cells, 0, 0)).toEqual([{ games: 50, alive: 0 }, { games: 0, alive: 0 }, { games: 30, alive: 30 }, { games: 20, alive: 20 }]);
  expect(tendedBySize(cells, null, 1)).toEqual([{ games: 0, alive: 0 }, { games: 0, alive: 0 }, { games: 2, alive: 2 }, { games: 20, alive: 20 }]);
});
test("le soglie vanno in ordine", () => { for (const s of [AGES.map((a) => a.to), REACHES, ALIVE]) expect([...s]).toEqual([...s].sort((a, b) => a - b)); });
