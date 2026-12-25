import { afterAll, beforeAll, describe, expect, it, test } from "vitest";
import { comparePrice, kindOf, middle, PRICE_STEPS, priceBars, priceStats, priceToScale, scaleToPrice, shopOffers, stepOf, whereIs } from "@/lib/passes";
import { openDb, type Db } from "@/server/db";
import { enqueueUniverses, ingestBatch, saveStores } from "@/server/ingest/ingest";
import { passCheck, passParams, passPrices } from "@/server/queries";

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
test("la scala dei prezzi va avanti e indietro senza uscire dai bordi", () => {
  expect([1, 5, 10_000, 50_000].map(priceToScale)).toEqual([0, 0, 100, 100]);
  for (const p of [5, 49, 99, 450, 2500, 10_000]) expect(scaleToPrice(priceToScale(p))).toBe(p);
});
test("un listino diventa un'offerta per tipo, senza i pass gratuiti", () => {
  expect([...shopOffers([["VIP", 100], ["VIP+", 300], ["VIP Max", 5000], ["Cartoon Cat", 10], ["2x Cash", 0]])]).toEqual([["all", { pass: "VIP", price: 100 }], ["vip", { pass: "VIP+", price: 300 }]]);
  expect(shopOffers([]).size).toBe(0); expect(shopOffers([["VIP", 0]]).size).toBe(0);
});
test("gli estremi della fascia contano come prezzi soliti", () => {
  expect([49, 50, 100, 200, 201].map((p) => whereIs(p, { low: 50, high: 200 }))).toEqual(["below", "usual", "usual", "usual", "above"]);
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

describe("i pass di un gioco accanto ai simili", () => {
  let db: Db;
  const ids = Array.from({ length: 60 }, (_, i) => i + 1);
  beforeAll(async () => {
    db = await openDb({ dir: null });
    await enqueueUniverses(db, [...ids, 99], "manual");
    // 1-45 sono Tycoon con 1.000+ giocatori, 46-60 Idle dello stesso genere. Il gioco 1 è il gioco guardato, il 60 non ha scelto un genere.
    await ingestBatch(db, [...ids, 99], ids.map((id) => ({ id, rootPlaceId: id * 10, name: `Gioco ${id}`, creatorId: 5, creatorType: "User" as const, creatorName: "autore", genre: id === 60 ? "All" : "Simulation", genreL2: id <= 45 ? "Tycoon" : "Idle", price: null, maxPlayers: 20,
      createdAt: "2020-01-01T00:00:00Z", updatedAt: "2020-02-01T00:00:00Z", playing: 1000 + id, visits: 1000, favorites: 1, upVotes: 9, downVotes: 1 })));
    await saveStores(db, [{ id: 1, passes: [["Mystery", 700], ["VIP", 100], ["VIP Max", 5000], ["Radio", 20], ["Free VIP", 0]] },
      ...ids.slice(1, 45).map((id) => ({ id, passes: [["VIP", id * 10], ...(id <= 21 ? [["2x Cash", 99]] : []), ...(id <= 6 ? [["Radio", 50]] : [])] as [string, number][] })),
      { id: 46, passes: [["VIP", 9999], ["Fly", 5]] }, { id: 47, passes: [] }]);
  });
  afterAll(() => db.close());
  it("confronta con lo stesso tema e non conta il gioco stesso", async () => {
    const r = (await passCheck(db, 1))!;
    expect(r.group).toEqual({ theme: "Tycoon", genre: "Simulation", min: 1000, games: 44, count: 1 });
    expect(r.passes.map((p) => [p.name, p.kind, p.where])).toEqual([["VIP Max", "VIP", "above"], ["Mystery", null, null], ["VIP", "VIP", "below"], ["Radio", "Music", null]]);
    expect(r.passes[0]!.usual).toMatchObject({ games: 44, share: 100, low: 120, mid: 230, high: 340 });
  });
  it("dice che un tipo manca solo se lo vendono abbastanza giochi simili", async () => {
    const r = (await passCheck(db, 1))!;
    expect(r.missing).toHaveLength(1);
    expect(r.missing[0]).toMatchObject({ kind: "money2", games: 20, low: 99, high: 99, example: { id: 21, pass: "2x Cash", price: 99 } });
    expect(r.missing[0]!.share).toBeCloseTo(20 / 44 * 100);
  });
  it("allarga il gruppo quando i simili sono pochi, e tace senza listino", async () => {
    expect((await passCheck(db, 46))!.group).toMatchObject({ theme: null, genre: "Simulation", games: 45 });
    expect(await passCheck(db, 47)).toMatchObject({ passes: [], missing: [{ kind: "vip" }, { kind: "money2" }] });
    expect(await passCheck(db, 60)).toMatchObject({ at: null, group: { theme: null, genre: null, games: 46 }, passes: [], missing: [] });
    expect(await passCheck(db, 12345)).toBeNull();
  });
});
