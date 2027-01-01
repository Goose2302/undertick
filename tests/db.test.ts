import { earningAtRank } from "@/lib/revenue";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openDb, type Db } from "@/server/db";
import { askCreator, claimDue, enqueueFound, enqueueUniverses, fillEarned, ingestBatch, nextCreator, saveCreatorGames, saveStores } from "@/server/ingest/ingest";
import { nextItems, saveItems } from "@/server/ingest/items";
import { importPast } from "@/server/ingest/past";
import { importPeaks } from "@/server/ingest/peaks";
import { importSeed, saveCharts } from "@/server/ingest/seed";
import { activity, chart, creatorParams, creatorProfile, creators, explorer, explorerParams, exportCsv, gameDetail, genreStats, mapGames, mapParams, nearRevenue, gameItems, home, launches, overview, peerBenchmark, profileKeys, series, trending, trendingParams } from "@/server/queries";
import { lifespan } from "@/server/lifespan";
import { nameCheck, nameParams, nameWords } from "@/server/names";
import type { GameSnapshot } from "@/server/sources/types";

/** Gira su PGlite in memoria. Con TEST_DATABASE_URL gira anche su Postgres/Timescale (database vuoto). */
const targets: [string, { url?: string; dir?: null }][] = [["PGlite", { dir: null }]];
if (process.env.TEST_DATABASE_URL) targets.push(["Postgres", { url: process.env.TEST_DATABASE_URL }]);

const HOUR = 3_600_000, DAY = 24 * HOUR;
const snap = (id: number, playing: number, over: Partial<GameSnapshot> = {}): GameSnapshot => ({
  id, rootPlaceId: id * 10, name: `Gioco ${id}`, creatorId: 5, creatorType: "User", creatorName: "autore", genre: "RPG", genreL2: null, price: null, maxPlayers: 20,
  createdAt: "2020-01-01T00:00:00Z", updatedAt: "2020-02-01T00:00:00Z", playing, visits: 1000, favorites: 1, upVotes: 90, downVotes: 10, ...over });
const P = (o: object = {}) => explorerParams.parse(o);

describe.each(targets)("ingest e query su %s", (_n, opts) => {
  let db: Db; const messages: string[] = []; const now = Date.now();
  beforeAll(async () => {
    db = await openDb(opts); db.subscribe((m) => messages.push(m));
    await new Promise((r) => setTimeout(r, 500));
    await enqueueUniverses(db, [1, 2, 3, 4, 5], "manual");
  });
  afterAll(() => db.close());

  it("costruisce media, delta e visite al giorno dai campioni", async () => {
    for (let h = 30; h >= 1; h--) await ingestBatch(db, [1, 2], [snap(1, h > 20 ? 1000 : 2000, { visits: 5000 - h * 10 }), snap(2, 0)], new Date(now - h * HOUR));
    await ingestBatch(db, [1, 2, 3, 4], [snap(1, 2000, { visits: 5000 }), snap(2, 0), snap(3, 15_000), snap(4, 40)], new Date(now));
    const r = await explorer(db, P());
    expect(r.rows.map((x) => x.id)).toEqual([3, 1, 4, 2]);
    const one = r.rows.find((x) => x.id === 1)!;
    expect(one.delta).toBeCloseTo(100, 0); expect(one.like).toBeCloseTo(90); expect(one.rev!.mid).toBeGreaterThan(0); expect(one.visitsDay).toBeCloseTo(240, 0); expect(one.rev!.basis).toBe(2);
    expect(one.spark.filter((v) => v !== null).length).toBeGreaterThan(20);
    expect(r.rows.find((x) => x.id === 3)!.delta).toBeNull(); // appena entrato: nessun confronto inventato
    // La stima c'è da subito, ma dichiara che le visite sono dedotte dai giocatori.
    expect(r.rows.find((x) => x.id === 3)!.rev).toMatchObject({ basis: 0 }); expect(r.rows.find((x) => x.id === 2)!.rev!.mid).toBe(0);
    const s = (await series(db, 1, "7d"))!;
    expect(s.points.length).toBeGreaterThanOrEqual(30); expect(s.points.at(-2)!.visits).toBe(10);
    for (const c of s.points) expect(c.avg).toBeLessThanOrEqual(c.max);
  });
  it("divide le visite fatte a sito chiuso fra gli intervalli saltati", async () => {
    await enqueueUniverses(db, [61], "manual");
    const noon = Math.floor(now / (24 * HOUR)) * 24 * HOUR - 12 * HOUR; // ieri a mezzogiorno UTC: gli intervalli non dipendono dall'ora della prova
    for (const [h, visits] of [[-168, 1000], [0, 71_000], [1, 71_500]] as const) await ingestBatch(db, [61], [snap(61, 100, { visits })], new Date(noon + h * HOUR));
    const of = async (tf: "30d" | "ALL") => (await series(db, 61, tf))!.points.map((p) => p.visits);
    expect(await of("ALL")).toEqual([null, 10_071]); // sette giorni, 70.500 visite: non un giorno solo da 70.500
    expect((await of("30d"))[1]).toBeLessThan(2000);
    await db.query("DELETE FROM universes WHERE universe_id=61");
  });
  it("stima il totale dall'uscita e lo riempie per chi aggiorna, giochi vuoti compresi", async () => {
    const earned = async () => (await explorer(db, P({ sort: "earned" }))).rows.map((x) => [x.id, x.earned!.mid] as const);
    const before = await earned();
    expect(before.every(([, v]) => v > 0)).toBe(true); expect(before.map(([, v]) => v)).toEqual(before.map(([, v]) => v).sort((a, b) => b - a));
    expect(before[0]![0]).toBe(1); // 5.000 visite contro 1.000
    const pace = new Map((await explorer(db, P())).rows.map((x) => [x.id, x.earned!.pace]));
    expect(pace.get(1)).toBeCloseTo(240, 0); expect(pace.get(3)).toBeGreaterThan(0); // misurato su 30 ore, oppure dedotto dai giocatori
    await db.query("UPDATE universe_stats SET earned_low=NULL, earned_mid=NULL, earned_high=NULL");
    expect((await explorer(db, P())).rows[0]!.earned).toBeNull();
    expect(await fillEarned(db)).toBe(4); expect(new Map(await earned()).get(2)).toBeCloseTo(new Map(before).get(2)!, 6); expect(await fillEarned(db)).toBe(0);
  });
  it("filtra per fascia, incluso 0 CCU, e cerca senza farsi ingannare dai jolly", async () => {
    const ids = async (o: object) => (await explorer(db, P(o))).rows.map((x) => x.id);
    expect(await ids({ tier: "zero" })).toEqual([2]); expect(await ids({ tier: "low" })).toEqual([4]);
    expect(await ids({ tier: "mid" })).toEqual([1]); expect(await ids({ tier: "high" })).toEqual([3]);
    expect(await ids({ tier: "big" })).toEqual([3, 1]); // la voce "Over 1,000 online" conta anche i giochi sopra 10.000
    for (const dir of ["asc", "desc"]) expect(await ids({ sort: "delta", tf: "12m", dir })).toEqual([3, 1, 4, 2]); // senza storico di un anno valgono i giocatori
    expect(await ids({ tier: "dormant" })).toEqual([]);
    expect(await ids({ q: "gioco 3" })).toEqual([3]); expect(await ids({ q: "%" })).toEqual([]);
    expect(await ids({ q: "https://www.roblox.com/it/games/30/Gioco" })).toEqual([3]); expect(await ids({ q: "https://www.roblox.com/games/31" })).toEqual([]);
    for (const sort of ["delta", "visits", "revenue", "rating", "age", "updated", "name"]) for (const tf of ["7d", "30d", "6m", "12m", "ALL"]) expect((await ids({ sort, tf, like: 50, age: "old", upd: "stale", fmt: "m", genre: "RPG" })).length).toBe(4);
    const o = await overview(db);
    const importing = async (key: string, done: number) => { await db.query("INSERT INTO worker_state (key, value, at) VALUES ($1, $2::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", [key, JSON.stringify({ at: 1, done, total: 10 })]); return (await overview(db)).seed; };
    expect(o.seed).toBeNull(); expect(await importing("seed", 4)).toEqual({ done: 4, total: 10, first: true }); expect(await importing("seed", 10)).toBeNull();
    expect(await importing("extra", 3)).toEqual({ done: 3, total: 10, first: false }); expect(await importing("extra", 10)).toBeNull(); await db.query("DELETE FROM worker_state WHERE key IN ('seed','extra')");
    expect(o.tiers.zero.games).toBe(1); expect(o.pending).toBe(1); expect(o.ccu).toBe(17_040);
  });
  it("marca dormiente e morto solo con abbastanza storico", async () => {
    await db.query("UPDATE universe_stats SET first_sample_at=now()-interval '40 days', last_active_at=now()-interval '35 days' WHERE universe_id=2");
    expect((await explorer(db, P({ tier: "dead" }))).rows[0]!.activity).toBe("dead");
    expect((await explorer(db, P({ tier: "dormant" }))).total).toBe(1);
  });
  it("registra update e breakout e li pubblica una volta sola", async () => {
    messages.length = 0;
    const up = "2026-12-20T00:00:00Z";
    await ingestBatch(db, [1], [snap(1, 6000, { updatedAt: up })], new Date(now + 1000));
    await ingestBatch(db, [1], [snap(1, 6100, { updatedAt: up })], new Date(now + 2000));
    await new Promise((r) => setTimeout(r, 300));
    expect(messages.filter((m) => m.includes('"breakout"'))).toHaveLength(1);
    expect(messages.filter((m) => m.includes('"ticks"'))).toHaveLength(2);
    expect((await series(db, 1, "ALL"))!.events.filter((e) => e.t * 1000 > now || e.kind === "update").map((e) => e.kind).sort()).toEqual(["breakout", "update"]);
  });
  it("prenota ogni gioco una sola volta e mette da parte quelli spariti", async () => {
    await db.query("UPDATE universe_stats SET next_poll_at = now() - interval '1 hour'");
    const a = await claimDue(db, 3, false), b = await claimDue(db, 50, true);
    expect(new Set([...a, ...b]).size).toBe(5); expect(a.length + b.length).toBe(5);
    await ingestBatch(db, [4], [], new Date());
    expect((await explorer(db, P())).rows.some((x) => x.id === 4)).toBe(false);
  });
  it("confronta con i pari del genere", async () => { expect((await peerBenchmark(db, 1))!.peers).toBeGreaterThanOrEqual(0); });
  it("collega giorni lontani per 30d e ALL", async () => {
    await db.query("INSERT INTO ccu_1d VALUES (1, date_trunc('day', now(), 'UTC') - interval '30 days', 100,100,100,100,100,1,1,1)");
    await ingestBatch(db, [1], [snap(1, 6000)], new Date(now + 5000));
    const r = (await explorer(db, P({ tf: "30d", q: "gioco 1" }))).rows[0]!;
    expect(r.delta).toBeGreaterThan(1000); void DAY;
  });
  it("il prezzo dei game pass cambia la stima e compare nel dettaglio", async () => {
    const before = (await gameDetail(db, 3, "24h"))!;
    await saveStores(db, [{ id: 3, passes: [["VIP", 398], ["Spada", 398]] }]);
    const after = (await gameDetail(db, 3, "24h"))!;
    expect(after.game.rev!.mid / before.game.rev!.mid).toBeCloseTo(2, 5); expect(after.store!.passes[0]).toEqual(["VIP", 398]);
  });
  it("registra novità, cambi di prezzo e ritiri, ma non alla prima lettura", async () => {
    const it = (id: number, price: number, kind: "pass" | "product" = "product") => ({ kind, id, name: `Oggetto ${id}`, price, createdAt: "2026-01-01T00:00:00Z" });
    await saveItems(db, 4, [it(1, 50), it(1, 90, "pass"), it(2, 100)], new Date(now - 2 * HOUR));
    let r = await gameItems(db, 4);
    expect(r.items.map((x) => x.price)).toEqual([100, 90, 50]); expect(r.changes).toEqual([]);
    await saveItems(db, 4, [it(1, 75), it(1, 90, "pass"), it(3, 10)], new Date(now - HOUR));
    r = await gameItems(db, 4);
    expect(r.items.map((x) => x.id)).toEqual([1, 1, 3]);
    expect(r.changes.map((c) => [c.id, c.change, c.old, c.now]).sort()).toEqual([[1, "price", 50, 75], [2, "gone", 100, null], [3, "new", null, 10]]);
    await saveItems(db, 4, [], new Date(now - 3 * HOUR)); // una lettura più vecchia non riporta indietro il listino
    expect((await gameItems(db, 4)).items).toHaveLength(3);
    expect((await gameDetail(db, 4, "24h"))!.store!.passes).toEqual([["Oggetto 1", 90]]);
    expect(await nextItems(db)).toBe(3); // il più giocato mai letto passa per primo
  });
  it("salva prezzi oltre il limite di un intero a 32 bit", async () => {
    await saveItems(db, 5, [{ kind: "pass", id: 1, name: "Assurdo", price: 9_999_999_999, createdAt: null }]);
    expect((await gameItems(db, 5)).items[0]!.price).toBe(9_999_999_999);
  });
  it("mappa, generi e giochi vicini a una cifra", async () => {
    expect((await mapGames(db, mapParams.parse({}))).map((g) => g.id)[0]).toBe(3); expect(await mapGames(db, mapParams.parse({ genre: "Horror" }))).toEqual([]);
    await enqueueUniverses(db, Array.from({ length: 20 }, (_, i) => 700 + i), "manual");
    await ingestBatch(db, [], Array.from({ length: 20 }, (_, i) => snap(700 + i, 10 * (i + 1), { genre: "Quiz", createdAt: i < 10 ? new Date(now - 30 * DAY).toISOString() : "2020-01-01T00:00:00Z" })), new Date(now));
    const q = (await genreStats(db, "genre")).find((g) => g.name === "Quiz")!;
    expect(q).toMatchObject({ games: 20, active: 20, hits: 0, playing: 2100 }); expect(q.topShare).toBeCloseTo(570 / 21); expect(q.newShare).toBeCloseTo(550 / 21);
    const near = await nearRevenue(db, 1); expect(near).toHaveLength(5); for (let i = 1; i < 5; i++) expect(near[i - 1]!.rev!.mid).toBeGreaterThanOrEqual(near[i]!.rev!.mid);
    await db.query("DELETE FROM universes WHERE universe_id BETWEEN 700 AND 719");
  });
  it("mette in fila i giochi di tendenza senza inventare la crescita che manca", async () => {
    await enqueueUniverses(db, Array.from({ length: 60 }, (_, i) => 800 + i), "manual");
    await ingestBatch(db, [], Array.from({ length: 60 }, (_, i) => snap(800 + i, i < 10 || i === 59 ? 5000 : 5, { genre: "Party", genreL2: i < 40 || i === 59 ? "Quiz" : "Minigame", visits: i === 5 ? 500 : 200_000, createdAt: new Date(now - (i === 39 ? 100 : 10) * DAY).toISOString() })), new Date(now));
    const t = await trending(db, trendingParams.parse({}));
    expect(t.pool).toBe(t.matching); expect(t.rows.every((r) => r.game.playing! >= 1000 && r.score >= 0 && r.score <= 100)).toBe(true);
    for (let i = 1; i < t.rows.length; i++) expect(t.rows[i - 1]!.score).toBeGreaterThanOrEqual(t.rows[i]!.score);
    expect(t.rows.find((r) => r.game.id === 1)).toMatchObject({ provisional: false }); expect(t.rows.find((r) => r.game.id === 800)).toMatchObject({ provisional: true, parts: { growth: null } });
    // Quiz: 41 giochi, meno quello con poche visite e quello uscito da troppo tempo. Minigame non ha abbastanza giochi grandi.
    expect(t.themes).toHaveLength(1); expect(t.themes[0]).toMatchObject({ name: "Quiz", genre: "Party", games: 11, playing: 55_000, growth: null, started: 39, hits: 10 }); expect(t.themes[0]!.rate).toBeCloseTo(1000 / 39); expect(t.themes[0]!.top).toHaveLength(3);
    const quiz = await trending(db, trendingParams.parse({ genre: "Party", theme: "Quiz", age: "30d" })); expect(quiz).toMatchObject({ pool: t.pool, matching: 11 }); expect(quiz.rows[0]!.score).toBe(t.rows.find((r) => r.game.id === quiz.rows[0]!.game.id)!.score);
    await db.query("DELETE FROM universes WHERE universe_id BETWEEN 800 AND 859");
  });
  it("legge i giochi nuovi con l'età all'ultima lettura", async () => {
    const ago = (d: number) => new Date(now - d * DAY).toISOString(), ids = [880, 881, 882, 883, 884, 885, 886];
    await enqueueUniverses(db, ids, "manual");
    await ingestBatch(db, [], [snap(880, 1000, { createdAt: ago(10), visits: 700 }), snap(881, 999, { createdAt: ago(20), visits: 100_000 }), snap(882, 5, { createdAt: ago(20), visits: 99_999 }), snap(883, 9000, { createdAt: ago(200), visits: 5e6 }), snap(884, 3000, { createdAt: ago(120), visits: 5e6 }), snap(886, 3000, { createdAt: null, visits: 5e6 })], new Date(now));
    await ingestBatch(db, [], [snap(885, 2000, { createdAt: ago(100), visits: 1e6 })], new Date(now - 95 * DAY)); // letto a 5 giorni e poi mai più
    const l = await launches(db);
    expect(l.hits.map((g) => g.id)).toEqual([884, 885, 880]); expect(l.hits.map((g) => Math.round(g.age))).toEqual([120, 5, 10]); expect(l.hits[2]).toMatchObject({ playing: 1000, visits: 700, name: "Gioco 880", genre: "RPG" });
    expect(l.rest).toEqual([[20, 100_000]]);
    await db.query("DELETE FROM universes WHERE universe_id BETWEEN 880 AND 886");
  });
  it("conta quanto durano i giochi per età, visite e giocatori medi", async () => {
    const ago = (d: number) => new Date(now - d * DAY).toISOString(), ids = [890, 891, 892, 893, 894, 895, 896], one = (id: number, playing: number, days: number, visits: number, over: Partial<GameSnapshot> = {}) => snap(id, playing, { createdAt: ago(days), updatedAt: ago(90), visits, genre: "Shooter", genreL2: "Durata", ...over });
    await enqueueUniverses(db, ids, "manual");
    await ingestBatch(db, [], [one(890, 5000, 400, 2e7, { updatedAt: ago(2) }), one(891, 0, 400, 1e6), one(892, 100, 29, 3e6), one(893, 9000, 400, 999_999), one(894, 150, 4000, 5e6, { genreL2: null }), one(895, 9000, 500, 5e6)], new Date(now));
    await db.query("UPDATE universes SET gone_at=now() WHERE universe_id=895");
    await ingestBatch(db, [], [one(896, 0, 700, 1e6)], new Date(now - 3 * HOUR)); await ingestBatch(db, [], [one(896, 400, 700, 1e6)], new Date(now)); // vuoto tre ore fa: conta la media, 200
    const l = await lifespan(db), t = l.themes.findIndex((x) => x.name === "Durata"), own = l.cells.filter((c) => c[0] === t).map((c) => c.slice(1)).sort();
    expect(l.themes[t]).toEqual({ name: "Durata", genre: "Shooter" }); expect(own).toEqual([[0, 1, 2, 0, 1], [4, 0, 0, 0, 1], [4, 0, 2, 0, 1], [4, 2, 3, 1, 1]]);
    expect(l.cells).toContainEqual([-1, 7, 1, 2, 0, 1]); expect(l.top.filter((g) => g.theme === t).map((g) => g.id)).toEqual([890, 896]); expect(l.top.find((g) => g.id === 894)).toMatchObject({ theme: -1, playing: 150 });
    await db.query("DELETE FROM universes WHERE universe_id BETWEEN 890 AND 896");
  });
  it("cerca un nome fra i giochi veri, senza quelli spariti", async () => {
    const ago = (d: number) => new Date(now - d * DAY).toISOString(), ids = Array.from({ length: 33 }, (_, i) => 850 + i);
    await enqueueUniverses(db, ids, "manual");
    await ingestBatch(db, [], ids.map((id, i) => snap(id, i < 3 ? 1000 + i : 5, { name: `[UPD] Vulcano ${i}`, createdAt: ago(i === 32 ? 100 : 10), visits: i === 31 ? 99_999 : 100_000 })), new Date(now));
    await db.query("UPDATE universes SET gone_at=now() WHERE universe_id=850");
    const w = await nameWords(db); expect(w.words.find((x) => x.word === "vulcano")).toMatchObject({ games: 32, started: 30, hits: 2 }); expect(w.words.find((x) => x.word === "vulcano")!.top.map((g) => g.id)).toEqual([852, 851, 853]);
    const c = await nameCheck(db, nameParams.parse({ name: " vulcano 2 " })); expect(c).toMatchObject({ sameTotal: 1 }); expect(c.same[0]).toMatchObject({ id: 852, playing: 1002 }); expect(c.words.map((x) => x.word)).toEqual(["vulcano", "2"]);
    expect((await nameCheck(db, nameParams.parse({ name: "vulcano 0" }))).sameTotal).toBe(0);
    for (const name of ["", "  ", "x".repeat(81)]) expect(() => nameParams.parse({ name })).toThrow();
    await db.query("DELETE FROM universes WHERE universe_id BETWEEN 850 AND 882");
  });
  it("riunisce le attività, somma i creator ed esporta senza formule", async () => {
    expect((await activity(db, [4])).filter((a) => a.item).map((a) => a.kind).sort()).toEqual(["gone", "new", "price"]);
    const c = await creators(db, creatorParams.parse({ sort: "revenue" })), all = await explorer(db, P());
    expect(c.rows[0]).toMatchObject({ id: 5, type: "User", name: "autore", games: all.total, top: { id: 3 } });
    expect(c.rows[0]!.playing).toBe(all.rows.reduce((a, r) => a + (r.playing ?? 0), 0));
    expect((await creators(db, creatorParams.parse({ q: "nessuno" }))).rows).toEqual([]);
    expect((await explorer(db, P({ creator: "User:5" }))).total).toBe(all.total); expect((await explorer(db, P({ creator: "Group:5" }))).total).toBe(0);
    await db.query("UPDATE universes SET name='=1+1, \"x\"' WHERE universe_id=1");
    expect(await exportCsv(db, P())).toContain(`"'=1+1, ""x"""`);
    await db.query("UPDATE universes SET name='Gioco 1' WHERE universe_id=1");
  });

  it("la scheda di un creator ha tutti i suoi giochi, e aprirla lo mette in cima alla fila", async () => {
    const all = await explorer(db, P()), five = { type: "User", id: 5 } as const, row = (await creators(db, creatorParams.parse({}))).rows[0]!;
    await db.query("INSERT INTO discovery_queue (kind, key, next_at) VALUES ('Group', 99, now() - interval '300 days'), ('User', 5, now() - interval '1 day') ON CONFLICT (kind, key) DO UPDATE SET next_at=EXCLUDED.next_at");
    const p = (await creatorProfile(db, five))!;
    expect(p).toMatchObject({ name: "autore", place: 1, checking: true, waiting: 0 }); expect(p.games.map((g) => g.id)).toEqual(all.rows.map((g) => g.id)); expect(p.games[0]!.by).toEqual(five);
    expect(p.games.reduce((n, g) => n + (g.playing ?? 0), 0)).toBe(row.playing);
    await askCreator(db, "User", 5); await askCreator(db, "User", 777);
    expect(await nextCreator(db)).toEqual({ ...five, asked: true }); // davanti a chi aspetta da 300 giorni
    expect(await nextCreator(db)).toEqual({ type: "Group", id: 99, asked: false });
    expect(await creatorProfile(db, { type: "User", id: 777 })).toBeNull(); expect(await db.query("SELECT 1 FROM discovery_queue WHERE key=777")).toEqual([]);
    await askCreator(db, "User", 5); expect((await db.query<{ old: boolean }>("SELECT next_at < now() AS old FROM discovery_queue WHERE kind='User' AND key=5"))[0]!.old).toBe(false); // appena letto: non si richiede
    // I giochi trovati sono suoi da subito e si leggono per primi, quelli già letti non cambiano turno né creator.
    await saveCreatorGames(db, { ...five, asked: true }, [{ id: 501, placeId: 5010, name: "Nuovo" }, { id: 1, placeId: 10, name: "Gioco 1" }]);
    expect((await creatorProfile(db, five))!).toMatchObject({ waiting: 1 }); expect(await claimDue(db, 1, true)).toEqual([501]);
    await db.query("DELETE FROM universes WHERE universe_id=501");
    expect(profileKeys.parse("User:5,Group:1")).toEqual([five, { type: "Group", id: 1 }]);
    for (const bad of ["", "User:5,", "User:1,User:2,User:3", "5"]) expect(() => profileKeys.parse(bad)).toThrow();
  });
  it("confronta con l'ultima lettura disponibile finché non ci sono 24 ore, e mai sotto i 50 giocatori", async () => {
    await enqueueUniverses(db, [20, 21], "manual");
    await ingestBatch(db, [20, 21], [snap(20, 1000), snap(21, 10)], new Date(now - 2 * HOUR));
    await ingestBatch(db, [20, 21], [snap(20, 1500), snap(21, 30)], new Date(now));
    const r = (await explorer(db, P({ q: "gioco 2" }))).rows;
    expect(r.find((x) => x.id === 20)).toMatchObject({ delta: 50, deltaFrom: new Date(now - 2 * HOUR).toISOString() });
    expect(r.find((x) => x.id === 21)!.delta).toBeNull();
  });
  it("salva le classifiche nell'ordine di Roblox e impara parole dai nomi", async () => {
    await enqueueFound(db, [{ id: 30, placeId: 1, name: "Pizza Tycoon" }, { id: 31, placeId: 2, name: "Pizza Obby" }], "explore");
    await saveCharts(db, [{ id: "top-earning", name: "Top Earning", ids: [31, 30, 1] }]);
    expect((await chart(db, "top-earning"))!.rows.map((x) => x.id)).toEqual([31, 30, 1]); const first = (await chart(db, "top-earning", 2))!; expect([first.total, first.rows.map((x) => x.id)]).toEqual([3, [31, 30]]); expect(await chart(db, "altro")).toBeNull();
    expect((await db.query<{ seen: number }>("SELECT seen FROM search_words WHERE word='pizza'"))[0]!.seen).toBe(2);
    expect((await home(db)).top.length).toBeGreaterThan(2);
  });
  it("corregge le stime con l'ordine di Top Earning e toglie la correzione a chi ne esce", async () => {
    const mid = async (id: number) => (await gameDetail(db, id, "24h"))!.game.rev!;
    await saveCharts(db, [{ id: "top-earning", name: "Top Earning", ids: [4, 3] }]);
    const a = await mid(4), b = await mid(3);
    expect(a.mid).toBeCloseTo(earningAtRank(1), 4); expect(b.mid).toBeCloseTo(earningAtRank(2), 4); expect(a.factor).toBeGreaterThan(1);
    expect(a.low).toBeCloseTo(a.mid / 2, 4); expect(a.high).toBeCloseTo(a.mid * 2, 4);
    await saveCharts(db, [{ id: "top-earning", name: "Top Earning", ids: [3] }]);
    expect((await mid(4)).factor).toBeNull(); expect((await mid(4)).mid).toBeLessThan(a.mid); expect((await mid(3)).mid).toBeCloseTo(earningAtRank(1), 4);
  });
  it("un giorno in un'altra posizione non fa saltare il totale dall'uscita", async () => {
    const rank = (ids: number[]) => saveCharts(db, [{ id: "top-earning", name: "Top Earning", ids }]);
    const games = [1, 2, 3].map((k) => 900 + k), t0 = now - 2 * DAY, at = (d: number) => new Date(t0 + d * DAY);
    const read = (d: number) => ingestBatch(db, games, games.map((id) => snap(id, 5000, { visits: 1_000_000_000 + d * 1_000_000 })), at(d));
    const get = async () => (await gameDetail(db, 901, "24h"))!.game;
    await enqueueUniverses(db, games, "manual"); await read(0); await rank(games); await read(1);
    const before = await get(); expect(before.earned!.day).toBeCloseTo(earningAtRank(1), 4);
    await rank([902, 903, 901]); await read(2);
    const after = await get();
    expect(after.rev!.mid).toBeCloseTo(earningAtRank(3), 4); // la stima di oggi segue la classifica
    expect(after.earned!.day).toBeCloseTo(earningAtRank(1) + (earningAtRank(3) - earningAtRank(1)) / 9, 4);
    expect(after.earned!.mid / before.earned!.mid).toBeGreaterThan(0.9); expect(after.earned!.mid).toBeLessThan(before.earned!.mid);
    await rank([3]); await db.query("DELETE FROM universes WHERE universe_id IN (901,902,903)");
  });
  it("dopo una pausa la media del guadagno aspetta la classifica nuova", async () => {
    const games = [911, 912], DAYS = 9, t0 = now - DAYS * DAY;
    const rank = (ids: number[], at: number) => saveCharts(db, [{ id: "top-earning", name: "Top Earning", ids }], new Date(at));
    const read = (at: number, v: number) => ingestBatch(db, games, games.map((id) => snap(id, 5000, { visits: v })), new Date(at));
    const day = async () => (await gameDetail(db, 911, "24h"))!.game.earned!.day!;
    await enqueueUniverses(db, games, "manual"); await read(t0, 1_000_000); await rank(games, t0);
    expect(await day()).toBeCloseTo(earningAtRank(1), 4);
    await read(now, 9_000_000); // Undertick si riapre: le letture arrivano prima della classifica
    expect(await day()).toBeCloseTo(earningAtRank(1), 4);
    await rank([912, 911], now);
    expect(await day()).toBeCloseTo((earningAtRank(1) + earningAtRank(2)) / 2, 4); // 7 giorni la prima, 7 la nuova
    await rank([3], now); await db.query("DELETE FROM universes WHERE universe_id IN (911,912)");
  });
  it("tiene il picco più alto con la sua ora e lo distingue da quello pubblicato da altri", async () => {
    const get = async (id: number) => (await gameDetail(db, id, "24h"))!.game;
    const t = new Date(now + 60_000), later = new Date(now + 120_000);
    await ingestBatch(db, [3], [snap(3, 16_000)], t); await ingestBatch(db, [3], [snap(3, 9000)], later);
    expect(await get(3)).toMatchObject({ peak: 16_000, peakSeen: 16_000, peakSeenAt: t.toISOString(), record: null });
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ut-")), "p.json");
    const write = (peaks: object[]) => writeFileSync(file, JSON.stringify({ v: 1, sources: { a: ["Fonte", "https://example.com/"] }, peaks }));
    write([{ id: 3, n: "x", p: 90_000, from: "2024-12-31", s: "a" }, { id: 1, n: "y", p: 50, from: "2024-01-01", to: "2024-12-31", min: true, s: "a", u: "https://example.com/y" }, { id: 77, n: "z", p: 5, from: "2024-01-01", s: "a" }]);
    expect(await importPeaks(db, file)).toBe(3); expect(await importPeaks(db, file)).toBe(3);
    expect(await get(3)).toMatchObject({ peak: 90_000, peakSeen: 16_000, record: { players: 90_000, atLeast: false, since: "2024-12-31", until: "2024-12-31", source: "Fonte", url: "https://example.com/" } });
    expect((await get(1)).record).toBeNull(); expect((await get(1)).peak).toBeGreaterThanOrEqual(2000); // superato da noi
    expect((await get(77)).playing).toBeNull(); // entra in catalogo e aspetta la prima lettura
    expect((await explorer(db, P({ sort: "peak" }))).rows[0]!.id).toBe(3);
    expect(await exportCsv(db, P({ sort: "peak" }))).toContain('90000,"2024-12-31","2024-12-31","Fonte"');
    await ingestBatch(db, [3], [snap(3, 95_000)], new Date(now + 180_000));
    expect(await get(3)).toMatchObject({ peak: 95_000, record: null });
    write([{ id: 3, n: "x", p: 1, from: "2024-12-31", s: "b" }]); await expect(importPeaks(db, file)).rejects.toThrow("fonte sconosciuta");
    write([]); await importPeaks(db, file); await db.query("DELETE FROM universes WHERE universe_id=77");
  });
  it("mostra i dati di prima di Undertick con la fonte, senza toccare i propri", async () => {
    const at = (iso: string) => Date.parse(iso) / 1000, day = Math.floor(now / 1000) - 10 * 86_400;
    await enqueueUniverses(db, [60], "manual");
    await ingestBatch(db, [60], [snap(60, 500, { visits: 9000, createdAt: "2024-01-01T00:00:00Z" })], new Date(now));
    const own = (await series(db, 60, "ALL"))!.points;
    // Senza letture altrui resta la media vera dall'uscita, e solo dove il periodo la contiene.
    expect((await series(db, 60, "ALL"))!.pastVisits).toMatchObject([{ from: at("2024-01-01T00:00:00Z"), source: null }]);
    expect((await series(db, 60, "30d"))!.pastVisits).toEqual([]); expect((await series(db, 60, "24h"))!).toMatchObject({ pastPlayers: [], pastVisits: [] });
    const file = path.join(mkdtempSync(path.join(tmpdir(), "ut-")), "past.gz");
    const write = (r: unknown[][]) => writeFileSync(file, gzipSync([{ v: 1, sources: { a: ["Fonte", "https://example.com/"] } }, { id: 60, r }].map((x) => JSON.stringify(x)).join("\n")));
    write([[at("2024-01-11T00:00:00Z"), 70, 1000, "a"], [day, null, 8000, "a"], [Math.floor(now / 1000) + 9, 9, 9, "a"]]);
    expect(await importPast(db, file)).toBe(3); expect(await importPast(db, file)).toBe(0);
    const s = (await series(db, 60, "ALL"))!;
    expect(s.points).toEqual(own); expect(s.pastPlayers).toEqual([{ t: at("2024-01-11T00:00:00Z"), players: 70, record: false, source: "Fonte", url: "https://example.com/" }]);
    expect(s.pastVisits).toHaveLength(3); expect(s.pastVisits[0]!.perDay).toBeCloseTo(100); expect(s.pastVisits[2]!.perDay).toBeCloseTo(100, 0);
    expect((await series(db, 60, "30d"))!.pastVisits).toHaveLength(1);
    write([[day, 1, 1, "b"]]); await expect(importPast(db, file)).rejects.toThrow("fonte sconosciuta");
    await db.query("DELETE FROM past_readings"); await db.query("DELETE FROM universes WHERE universe_id=60");
  });
  it("mette in fila per voto contando quanti sono i voti", async () => {
    await enqueueUniverses(db, [50, 51, 52], "manual");
    await ingestBatch(db, [50, 51, 52], [snap(50, 5, { name: "voto a", upVotes: 2, downVotes: 0 }), snap(51, 5, { name: "voto b", upVotes: 98_000, downVotes: 2000 }), snap(52, 5, { name: "voto c", upVotes: 0, downVotes: 0 })], new Date(now));
    const ids = async (dir: string) => (await explorer(db, P({ q: "voto", sort: "rating", dir }))).rows.map((x) => x.id);
    expect(await ids("desc")).toEqual([51, 50, 52]); expect(await ids("asc")).toEqual([50, 51, 52]); // senza voti sta sempre in fondo
    await db.query("DELETE FROM universes WHERE universe_id IN (50,51,52)");
  });
  it("importa il catalogo di partenza una volta sola e non tocca i giochi già noti", async () => {
    const at = Math.floor(now / 1000) - 3600, file = path.join(mkdtempSync(path.join(tmpdir(), "ut-")), "c.ndjson.gz");
    const g = (id: number) => ({ id, pl: 1, n: `Seme ${id}`, c: [9, "Group", "Studio"], g: "RPG", g2: null, pr: null, mp: 10, cr: null, up: null, fav: 1, v: [9, 1], ic: null, s: [[at - 7200, 100, 1000], [at, 200, 2000]], ps: [["VIP", 100]], pt: at });
    writeFileSync(file, gzipSync([{ v: 1, at, games: 2, charts: [{ id: "x", name: "X", at, games: [40] }], market: [[at, 5, 1]] }, g(40), g(1)].map((x) => JSON.stringify(x)).join("\n")));
    expect(await importSeed(db, file)).toBe(2); expect(await importSeed(db, file)).toBe(0);
    // I giochi aggiunti dopo hanno un segno a parte: arrivano anche a chi ha già il catalogo.
    const more = `${file}.extra`; writeFileSync(more, gzipSync([{ v: 1, at: at - 60, games: 1, charts: [], market: [] }, g(41)].map((x) => JSON.stringify(x)).join("\n")));
    expect(await importSeed(db, more, () => false, "extra")).toBe(1); expect(await importSeed(db, more, () => false, "extra")).toBe(0);
    expect((await gameDetail(db, 41, "24h"))!.game.name).toBe("Seme 41");
    const d = (await gameDetail(db, 40, "24h"))!;
    expect(d.game).toMatchObject({ playing: 200, visitsDay: 12_000, passMedian: 100, like: 90, delta: 100 }); expect(d.game.rev!.basis).toBe(1);
    expect((await gameDetail(db, 1, "24h"))!.game.name).toBe("Gioco 1");
  });
});
