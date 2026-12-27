import { expect, test } from "vitest";
import { creatorHref, leaning, parseKey, robloxHref, studioStats } from "@/lib/studio";
import type { ExplorerRow } from "@/lib/types";

const game = (id: number, o: Partial<ExplorerRow>) => ({ id, name: `G${id}`, genre: "RPG", sub: null, playing: 0, visits: 0, visitsDay: null, rev: null, earned: null, createdAt: null, updatedAt: null, ...o }) as ExplorerRow;
const usd = (mid: number) => ({ low: mid / 2, mid, high: mid * 2 });

test("somma i giochi e conta successi e traguardi, con i dati che mancano a parte", () => {
  const s = studioStats([
    game(1, { playing: 900, visits: 2e6, visitsDay: 10, sub: "Tycoon", rev: { ...usd(10), basis: 2, factor: null }, earned: { ...usd(100), pace: null, day: null }, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" }),
    game(2, { playing: 1000, visits: 1e5, sub: "Tycoon", rev: { ...usd(5), basis: 0, factor: null }, createdAt: "2026-05-01T00:00:00Z" }),
    game(3, { playing: 100, visits: 99_999, genre: "All" }), game(4, { visits: null })]);
  expect(s).toMatchObject({ games: 4, playing: 2000, visits: 2_199_999, visitsDay: 10, rev: { low: 7.5, mid: 15, high: 30 }, earned: usd(100), hits: 1, started: 2, newest: "2026-05-01T00:00:00Z", updated: "2026-12-01T00:00:00Z" });
  expect(s.milestones.map((m) => m.games)).toEqual([2, 1, 0, 0, 0]);
  expect(s.top!.game.id).toBe(2); expect(s.top!.share).toBe(50);
  expect(s.themes.map((t) => [t.name, t.games])).toEqual([["Tycoon", 2], ["No genre set", 1], ["RPG", 1]]);
  expect(s.themes.reduce((n, t) => n + t.share, 0)).toBeCloseTo(100);
});
test("un creator vuoto non divide per zero", () => {
  const s = studioStats([game(1, {})]);
  expect(s.top).toBeNull(); expect(s.themes[0]!.share).toBe(0); expect(leaning(s)).toBe("nobody is playing right now");
  expect(studioStats([])).toMatchObject({ games: 0, playing: 0, top: null, newest: null, themes: [] });
});
test("dice quanto pesa il gioco più grande", () => {
  const top = (share: number) => ({ game: game(1, {}), share });
  expect(leaning({ games: 1, top: top(100) })).toContain("only game");
  expect([80, 50, 49.9].map((v) => leaning({ games: 3, top: top(v) }))).toEqual(["almost everything rides on one game", "most players are in one game", "players are spread over several games"]);
});
test("legge solo chiavi vere e scrive gli indirizzi", () => {
  expect(parseKey("Group:123")).toEqual({ type: "Group", id: 123 });
  for (const bad of [null, "", "Group:", "Group:0", "group:1", "Bot:1", "User:1,User:2", "User:1 ", "undefined:5", `User:${"9".repeat(16)}`]) expect(parseKey(bad)).toBeNull();
  expect([creatorHref({ type: "Group", id: 1 }), creatorHref({ type: "User", id: 2 })]).toEqual(["/creators/group/1", "/creators/user/2"]);
  expect(robloxHref({ type: "User", id: 2 })).toBe("https://www.roblox.com/users/2/profile");
});
