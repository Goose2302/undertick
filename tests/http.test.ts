import { describe, expect, it } from "vitest";
import { HttpError, RobloxHttp } from "@/server/sources/http";
import { RobloxSource } from "@/server/sources/roblox";
import { nextPollDelay, isBreakout } from "@/server/ingest/planner";

function clock() { let t = 0; return { now: () => t, sleep: async (ms: number) => { t += ms; } }; }
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers });

describe("client HTTP", () => {
  it("rispetta la distanza minima tra richieste", async () => {
    const c = clock(), at: number[] = [];
    const h = new RobloxHttp({ ...c, fetch: async () => { at.push(c.now()); return json({}); } });
    for (let i = 0; i < 3; i++) await h.json("https://games.roblox.com/x", { name: "g", spacing: 7000 });
    expect(at).toEqual([0, 7000, 14_000]);
  });
  it("attende Retry-After e poi riesce", async () => {
    const c = clock(); let n = 0;
    const h = new RobloxHttp({ ...c, fetch: async () => (n++ === 0 ? json({}, 429, { "retry-after": "30" }) : json({ ok: 1 })) });
    await h.json("https://games.roblox.com/x", { name: "g", spacing: 1000 });
    expect(n).toBe(2); expect(c.now()).toBeGreaterThanOrEqual(30_000);
  });
  it("non ritenta gli errori 4xx", async () => {
    let n = 0;
    const h = new RobloxHttp({ ...clock(), fetch: async () => { n++; return json({}, 400); } });
    await expect(h.json("https://games.roblox.com/x", { name: "g", spacing: 0 })).rejects.toBeInstanceOf(HttpError);
    expect(n).toBe(1);
  });
});
describe("RobloxSource", () => {
  it("unisce giochi e voti, tiene i giochi a 0 CCU e scarta i moderati", async () => {
    const f = async (u: string | URL | Request) => String(u).includes("/votes")
      ? json({ data: [{ id: 1, upVotes: 9, downVotes: 1 }] })
      : json({ data: [{ id: 1, rootPlaceId: 2, name: "A", creator: { id: 3, type: "Group", name: "S" }, playing: 0, visits: 5, genre_l1: "RPG" }, { id: 0, name: "", playing: 0 }] });
    const r = await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).fetchGames([1, 99]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 1, playing: 0, upVotes: 9, creatorType: "Group", genre: "RPG" });
  });
  it("conserva il campione CCU se i voti non rispondono", async () => {
    const f = async (u: string | URL | Request) => (String(u).includes("/votes") ? json({}, 500) : json({ data: [{ id: 1, playing: 7, visits: 5 }] }));
    const r = await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).fetchGames([1]);
    expect(r[0]).toMatchObject({ playing: 7, upVotes: null });
  });
});
describe("RobloxSource, gruppi", () => {
  it("riconosce il proprietario dal gruppo e non dal rango", async () => {
    const asked: string[] = [];
    const f = async (u: string | URL | Request) => {
      asked.push(String(u));
      return String(u).includes("/groups/roles")
        ? json({ data: [[10, 1], [10, 5], [11, 255], [12, 255], [13, 1]].map(([id, rank]) => ({ group: { id }, role: { rank } })) })
        : json({ data: [{ id: 10, owner: { id: 7, type: "User" } }, { id: 11, owner: { id: 7, type: "User" } }, { id: 12, owner: { id: 8, type: "User" } }, { id: 13, owner: null }] });
    };
    expect(await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).ownedGroups(7)).toEqual([10, 11]);
    expect(asked[1]).toMatch(/groupIds=10,11,12,13$/);
  });
});
describe("RobloxSource, classifiche e prezzi", () => {
  it("legge tutte le pagine delle classifiche", async () => {
    const f = async (u: string | URL | Request) => String(u).endsWith("sortsPageToken=")
      ? json({ sorts: [{ sortId: "filtri" }, { sortId: "a", sortDisplayName: "A", games: [{ universeId: 1, rootPlaceId: 2, name: " Uno " }] }], nextSortsPageToken: "p2" })
      : json({ sorts: [{ sortId: "top-earning", sortDisplayName: "Top Earning", games: [{ universeId: 3 }] }] });
    const r = await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).charts();
    expect(r).toEqual([{ id: "a", name: "A", games: [{ id: 1, placeId: 2, name: "Uno" }] }, { id: "top-earning", name: "Top Earning", games: [{ id: 3, placeId: null, name: "" }] }]);
  });
  it("legge Top Earning fino in fondo, e tiene i primi 100 se le altre pagine mancano", async () => {
    const run = async (broken: boolean) => (await new RobloxSource(new RobloxHttp({ ...clock(), fetch: (async (u: string | URL | Request) => !String(u).includes("get-sort-content") ? json({ sorts: [{ sortId: "top-earning", sortDisplayName: "Top Earning", games: [{ universeId: 1 }] }] })
      : String(u).endsWith("pageToken=") ? json({ games: [{ universeId: 1 }, { universeId: 2 }], nextPageToken: "p2" })
      : broken ? json({}, 400) : json({ games: [{ universeId: 2 }, { universeId: 3 }] })) as typeof fetch })).charts())[0]!.games.map((g) => g.id);
    expect(await run(false)).toEqual([1, 2, 3]); expect(await run(true)).toEqual([1]);
  });
  it("unisce game pass e prodotti in vendita, seguendo le pagine", async () => {
    const f = async (u: string | URL | Request) => String(u).includes("/game-passes") ? json({ gamePasses: [{ id: 1, name: "VIP", isForSale: true, price: 99, created: "2026-01-01" }], nextPageToken: null })
      : String(u).endsWith("cursor=") ? json({ developerProducts: [{ ProductId: 9, DeveloperProductId: 5, Name: "Gemme", IsForSale: true, PriceInRobux: 20 }, { ProductId: 8, IsForSale: false, PriceInRobux: 5 }], nextPageCursor: "c2" })
      : json({ developerProducts: [{ ProductId: 7, Name: "Monete", IsForSale: true, PriceInRobux: 10, Created: "2026-02-02" }] });
    expect(await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).items(1)).toEqual([
      { kind: "pass", id: 1, name: "VIP", price: 99, createdAt: "2026-01-01" }, { kind: "product", id: 5, name: "Gemme", price: 20, createdAt: null }, { kind: "product", id: 7, name: "Monete", price: 10, createdAt: "2026-02-02" }]);
    await expect(new RobloxSource(new RobloxHttp({ ...clock(), fetch: (async () => json({ gamePasses: [] })) as typeof fetch })).items(1)).rejects.toThrow("Unexpected");
  });
  it("conta solo i game pass in vendita", async () => {
    const f = async () => json({ gamePasses: [{ name: "VIP", isForSale: true, price: 99 }, { name: "Vecchio", isForSale: false, price: 10 }, { name: "Vuoto", isForSale: true, price: null }] });
    expect(await new RobloxSource(new RobloxHttp({ ...clock(), fetch: f as typeof fetch })).passes(1)).toEqual([["VIP", 99]]);
  });
});
describe("pianificazione", () => {
  it("campiona spesso i grandi e dirada gli zeri fino a 30 giorni", () => {
    const d = [20_000, 5_000, 500, 5].map((p) => nextPollDelay(p, 0));
    expect(d).toEqual([...d].sort((a, b) => a - b));
    expect(nextPollDelay(0, 1)).toBe(86_400_000);
    expect(nextPollDelay(0, 50)).toBe(30 * 86_400_000);
    expect(nextPollDelay(0, 50, true)).toBe(15 * 60_000);
  });
  it("segnala un breakout solo con salto assoluto e storico sufficiente", () => {
    expect(isBreakout(900, 500, 24)).toBe(true);
    expect(isBreakout(30, 10, 24)).toBe(false);
    expect(isBreakout(900, 500, 3)).toBe(false);
    expect(isBreakout(900, null, 24)).toBe(false);
  });
});
