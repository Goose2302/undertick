import { expect, test } from "vitest";
import { PARTS, reasons, themeScores, successScore } from "@/lib/success";
const all = (v: number) => ({ growth: v, age: v, likes: v, revenue: v, visits: v });
test("i pesi fanno 100 e il voto resta tra 0 e 100", () => {
  expect(PARTS.reduce((s, p) => s + p.weight, 0)).toBe(100);
  expect([successScore(all(0)).score, successScore(all(100)).score, successScore(all(140)).score]).toEqual([0, 100, 100]);
  expect(successScore({ ...all(0), growth: 100 })).toEqual({ score: 35, provisional: false });
});
test("una parte che manca non abbassa il voto, ma lo rende provvisorio se è la crescita", () => {
  expect(successScore({ ...all(80), growth: null })).toEqual({ score: 80, provisional: true });
  expect(successScore({ ...all(80), likes: null })).toEqual({ score: 80, provisional: false });
  expect(successScore({ growth: null, age: null, likes: null, revenue: null, visits: null }).score).toBe(0);
});
test("il perché usa i numeri veri del gioco", () => {
  const g = { delta: 157, like: 62, visitsDay: 1_200_000 };
  expect(reasons({ growth: 95, age: 96.4, likes: 12, revenue: 90, visits: 50 }, g)).toEqual({ good: ["players +157%", "bigger than 96% of games its age"], bad: "only 62% likes" });
  expect(reasons({ growth: 5, age: 100, likes: 50, revenue: 50, visits: 99 }, { ...g, delta: -20 })).toMatchObject({ good: ["bigger than 99% of games its age", "1.2M visits a day"], bad: "players -20%" });
  expect(reasons({ ...all(50), growth: null }, g)).toEqual({ good: [], bad: null });
});

test("il voto di un tema confronta i temi tra loro e salta la percentuale che manca", () => {
  expect(themeScores([{ growth: 10, hits: 80, rate: 30 }, { growth: -5, hits: 40, rate: 10 }, { growth: 2, hits: 1, rate: null }])).toEqual([100, 15, 29]);
  expect(themeScores([{ growth: null, hits: 5, rate: null }])).toEqual([50]);
});
