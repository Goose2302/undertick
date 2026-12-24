import { afterAll, beforeAll, describe, expect, it, test } from "vitest";
import { comparePrice, kindOf, middle, PRICE_STEPS, priceBars, priceStats, stepOf } from "@/lib/passes";
import { openDb, type Db } from "@/server/db";
import { enqueueUniverses, ingestBatch, saveStores } from "@/server/ingest/ingest";
import { passParams, passPrices } from "@/server/queries";

test("riconosce il tipo di pass dal nome, e tace quando il nome non lo dice", () => {
  const kinds = (...names: string[]) => names.map(kindOf);
  expect(kinds("👑 VIP 👑", "[50% OFF] ULTIMATE VIP BUNDLE", "Starter Pack", "HD Admin", "🍀 2x Lucky", "Double Jump")).toEqual(["vip", "vip", "starter", "admin", "luck", "speed"]);
  expect(kinds("x2 Cash", "DOUBLE COINS", "2X EXP", "2x Damage", "x25 Training", "1.25x Multiplier")).toEqual(["money2", "money2", "xp2", "boost2", "boost3", null]);
  expect(kinds("+2 Pet Slots", "AUTO_REBIRTH", "Jetpack", "Laser Gun", "Boombox", "Fire Trail", "Early Access")).toEqual(["space", "auto", "fly", "weapon", "music", "look", "premium"]);
  expect(kinds("Cartoon Cat", "Scar", "Everything", "", "حزمة")).toEqual([null, null, null, null, null]);
});
test("il prezzo di mezzo è sempre un prezzo che esiste", () => {
  expect(middle([400, 100])).toBe(100); expect(middle([5, 1, 3])).toBe(3); expect(middle([7])).toBe(7);
});
test("sotto dieci giochi non c'è un prezzo tipico", () => {
  expect(priceStats(Array(9).fill(99))).toBeNull();
  expect(priceStats([10, 20, 30, 40, 50, 60, 70, 80, 90, 90])).toMatchObject({ games: 10, low: 30, mid: 50, high: 80 });
  expect(priceStats([10, 20, 30, 40, 50, 60, 70, 80, 90, 90])!.prices.at(-1)).toEqual([90, 2]);
});
test("le fasce contano ogni gioco una volta, bordi compresi", () => {
  expect(PRICE_STEPS.map((s) => stepOf(s))).toEqual(PRICE_STEPS.map((_, i) => i)); expect(stepOf(0)).toBe(-1); expect(stepOf(49)).toBe(1);
  expect(priceBars([[1, 1], [24, 2], [25, 3], [1999, 4], [999_999_999, 5]])).toEqual([3, 3, 0, 0, 0, 0, 0, 0, 4, 5]);
});
test("confronta un prezzo con gli altri", () => {
  expect(comparePrice([[50, 1], [100, 2], [200, 1]], 100)).toEqual({ more: 25, same: 50, less: 25 });
  expect(comparePrice([], 100)).toEqual({ more: 0, same: 0, less: 0 });
});

describe("prezzi dei pass dal catalogo", () => {
  let db: Db;
  const ids = Array.from({ length: 14 }, (_, i) => i + 1);
  beforeAll(async () => {
    db = await openDb({ dir: null });
    await enqueueUniverses(db, ids, "manual");
    await ingestBatch(db, ids, ids.map((id) => ({ id, rootPlaceId: id * 10, name: `Gioco ${id}`, creatorId: 5, creatorType: "User" as const, creatorName: "autore", genre: id <= 11 ? "RPG" : "Action", genreL2: id <= 10 ? "Action RPG" : null, price: null, maxPlayers: 20,
      createdAt: "2020-01-01T00:00:00Z", updatedAt: "2020-02-01T00:00:00Z", playing: id === 13 ? 500 : 1000 + id, visits: 1000, favorites: 1, upVotes: 9, downVotes: 1 })));
    // Il gioco 1 vende molti VIP ma conta una volta sola. Il 12 non vende niente, il 13 ha pochi giocatori, il 14 non è stato letto.
    await saveStores(db, [{ id: 1, passes: [["VIP", 100], ["VIP+", 300], ["VIP Max", 5000], ["Cartoon Cat", 10]] }, ...ids.slice(1, 11).map((id) => ({ id, passes: [["VIP", id * 10]] as [string, number][] })), { id: 12, passes: [] }, { id: 13, passes: [["VIP", 9999]] }]);
  });
  afterAll(() => db.close());
  it("conta ogni gioco una volta e lascia fuori chi non c'entra", async () => {
    const r = await passPrices(db, passParams.parse({}));
    expect(r).toMatchObject({ read: 12, selling: 11, passes: 14, named: 13, shop: { count: 1, cheapest: 60, dearest: 70 } });
    expect(r.kinds.map((k) => [k.kind, k.games])).toEqual([["all", 11], ["vip", 11]]);
    expect(r.kinds[1]).toMatchObject({ low: 40, mid: 70, high: 100 }); expect(r.kinds[1]!.prices.at(-1)).toEqual([300, 1]);
    expect(r.kinds[1]!.top.map((g) => g.id)).toEqual([11, 10, 9, 8]);
    expect(r.genres).toEqual([{ name: "RPG", games: 11 }]); expect(r.themes).toEqual([]);
  });
  it("filtra per genere, tema e giocatori", async () => {
    expect(await passPrices(db, passParams.parse({ genre: "RPG", theme: "Action RPG" }))).toMatchObject({ selling: 10, themes: [{ name: "Action RPG", games: 10 }] });
    expect(await passPrices(db, passParams.parse({ genre: "Action" }))).toMatchObject({ read: 1, selling: 0, shop: null, kinds: [] });
    expect((await passPrices(db, passParams.parse({ min: "100" }))).selling).toBe(12);
    expect(() => passParams.parse({ min: 5 })).toThrow();
  });
});
