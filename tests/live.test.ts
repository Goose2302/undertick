import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { valueAt, view } from "@/lib/live-view";
import { Steady, type Stretch } from "@/lib/steady";
import { openDb, type Db } from "@/server/db";
import { enqueueUniverses, ingestBatch } from "@/server/ingest/ingest";
import { LiveHub } from "@/server/live";

const T = 1_800_000_000_000;
const feed = (pairs: [number, number][], s = new Steady()) => { for (const [sec, v] of pairs) s.push(T + sec * 1000, v); return s.list.map((x) => x[2]); };

describe("letture ravvicinate", () => {
  it("ignora i salti tra copie non allineate, come nelle risposte vere di Roblox", () => {
    expect(feed([[0, 411066], [4, 414348], [7, 411066], [11, 414348], [23, 411066], [29, 414348], [61, 411066], [64, 414348], [105, 410905], [107, 414348], [127, 410905], [133, 414348], [139, 410905]])).toEqual([411066, 414348, 410905]);
  });
  it("accetta un numero che torna davvero", () => {
    expect(feed([[0, 5], [5, 6], [10, 6], [15, 5], [40, 5], [66, 5], [76, 5]])).toEqual([5, 6, 5]);
    expect(feed([[0, 5], [60, 6], [120, 5], [180, 5], [240, 5]])).toEqual([5, 6, 5]); // una lettura al minuto
    expect(feed([[0, 5], [20, 6], [90, 5], [95, 5], [100, 6]])).toEqual([5, 6]); // dopo una pausa il numero vecchio non passa per nuovo
  });
  it("tiene un punto prima della finestra e scarta letture fuori ordine", () => {
    const s = new Steady(60_000); for (let i = 0; i < 10; i++) s.push(T + i * 30_000, i);
    expect(s.list[0]![0]).toBeLessThan(T + 210_000); expect(s.list[1]![0]).toBeGreaterThanOrEqual(T + 210_000); expect(s.push(T, 99)).toBe(false);
  });
});

describe("vista", () => {
  const line: Stretch[] = [[T, T + 55_000, 1000], [T + 60_000, T + 115_000, 1100], [T + 120_000, T + 170_000, 1050]];
  it("legge il numero in un istante", () => { expect(valueAt(line, T - 1)).toBeNull(); expect(valueAt(line, T + 57_000)).toBe(1000); expect(valueAt(line, T + 999_000)).toBe(1050); });
  it("parte dalla prima lettura quando la storia è corta e arriva fino ad adesso", () => {
    const v = view(line, T + 173_000, T + 173_000, 300_000);
    expect(v.from).toBe(T); expect(v.points.at(-1)).toEqual([T + 173_000, 1050]); expect([v.min, v.max, v.tail]).toEqual([1000, 1100, 2]);
    expect(view([[T, T, 7]], T, T, 300_000).from).toBe(T - 60_000);
  });
  it("lascia fuori ciò che non si vede e non ingigantisce variazioni minime", () => {
    const v = view(line, T + 173_000, T + 173_000, 60_000); expect(v.min).toBe(1050); expect(v.max).toBe(1100); expect(v.points[0]![0]).toBe(T + 60_000);
    const f = view([[T, T, 100_000], [T + 5000, T + 5000, 100_001]], T + 9000, T + 9000, 300_000); expect(f.hi - f.lo).toBeCloseTo(200);
  });
});

describe("letture live nel database", () => {
  let db: Db; const messages: string[] = [], calls: number[][] = []; let playing = 500;
  const source = { players: async (ids: number[]) => { calls.push(ids); return ids.map((id) => ({ id, playing: id === 1 ? playing : 9000, visits: 2000 })); } };
  beforeAll(async () => {
    db = await openDb({ dir: null }); db.subscribe((m) => messages.push(m)); await enqueueUniverses(db, [1, 2], "manual");
    const snap = (id: number, n: number) => ({ id, rootPlaceId: id, name: `Gioco ${id}`, creatorId: null, creatorType: null, creatorName: null, genre: null, genreL2: null, price: null, maxPlayers: 10, createdAt: null, updatedAt: null, playing: n, visits: 1000, favorites: 0, upVotes: null, downVotes: null });
    await ingestBatch(db, [1, 2], [snap(1, 400), snap(2, 9000)], new Date(Date.now() - 300_000)); messages.length = 0;
  });
  afterAll(() => db.close());
  it("legge i giochi aperti, salva solo i loro cambi e unisce lo storico", async () => {
    const hub = new LiveHub(db, source), open = hub.watch(1);
    await new Promise((r) => setTimeout(r, 200)); await hub.step();
    expect((await open).line.map((s) => s[2])).toEqual([400, 500]);
    expect(calls[0]!.sort()).toEqual([1, 2]); // il gioco 2 è tra i più giocati: si legge ma non si salva
    playing = 650; const at = Date.now(); await hub.step(new Date(at + 5000)); await hub.step(new Date(at + 10_000));
    expect(calls.slice(1)).toEqual([[1], [1]]);
    const n = async (id: number) => (await db.query<{ playing: number }>("SELECT playing FROM samples WHERE universe_id=$1 ORDER BY ts", [id])).map((r) => r.playing);
    expect(await n(1)).toEqual([400, 500, 650]); expect(await n(2)).toEqual([9000]);
    expect((await db.query("SELECT playing, peak_all FROM universe_stats WHERE universe_id=1"))[0]).toEqual({ playing: 650, peak_all: 650 });
    const peakAt = async () => (await db.query<{ peak_at: string }>("SELECT peak_at FROM universe_stats WHERE universe_id=1"))[0]!.peak_at;
    expect(new Date(await peakAt()).getTime()).toBe(at + 5000); // il record porta il momento della lettura live che lo ha fatto
    expect(messages.map((m) => JSON.parse(m).rows)).toEqual([[[1, 500]], [[1, 650]]]);
    await hub.step(new Date(at + 40_000)); expect(calls.length).toBe(3); // pagina chiusa: nessuna richiesta
  });
});
