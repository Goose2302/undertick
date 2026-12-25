import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { createGunzip } from "node:zlib";
import type { Db } from "../db.ts";
import type { Pass } from "../sources/types.ts";
import { medianPrice } from "../../lib/revenue.ts";
import { applyEarningOrder, learnWords, refreshStats } from "./ingest.ts";
import { nextPollDelay } from "./planner.ts";

/**
 * Catalogo di partenza: giochi reali letti dalle API pubbliche di Roblox (data/README.md).
 * Serve ad aprire Undertick con tutto il catalogo invece che vuoto. Ogni riga conserva l'ora vera
 * delle letture, e un gioco già presente nel database non viene mai sovrascritto.
 */
interface Meta { v: 1; at: number; games: number; charts: { id: string; name: string; at: number; games: number[] }[]; market: [ts: number, ccu: number, games: number][] }
interface SeedGame {
  id: number; pl: number | null; n: string; c: [id: number, type: "User" | "Group", name: string] | null; g: string | null; g2: string | null;
  pr: number | null; mp: number | null; cr: string | null; up: string | null; fav: number | null; v: [up: number, down: number] | null; ic: string | null;
  s: [ts: number, playing: number, visits: number | null][]; ps: Pass[] | null; pt: number | null;
}
export const seedFile = () => path.join(process.cwd(), "data", "catalog.ndjson.gz");
/** Giochi trovati dopo il catalogo di partenza (dev/grow.ts). Arrivano anche a chi usa già Undertick, con un aggiornamento. */
export const extraFile = () => path.join(process.cwd(), "data", "extra.ndjson.gz");

export async function importSeed(db: Db, file = seedFile(), aborted = () => false, key = "seed"): Promise<number> {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return 0;
  const lines = createInterface({ input: createReadStream(/*turbopackIgnore: true*/ file).pipe(createGunzip()), crlfDelay: Infinity });
  let meta: Meta | null = null, batch: SeedGame[] = [], done = 0;
  const mark = (value: object) => db.query(
    `INSERT INTO worker_state (key, value, at) VALUES ($2, $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, at=now()`, [JSON.stringify(value), key]);
  const charts = (m: Meta) => saveCharts(db, m.charts.map((c) => ({ id: c.id, name: c.name, ids: c.games })), new Date(m.at * 1000));
  for await (const line of lines) {
    if (!meta) {
      meta = JSON.parse(line) as Meta;
      const last = (await db.query<{ value: { at: number; done: number; total: number } }>("SELECT value FROM worker_state WHERE key=$1", [key]))[0]?.value;
      if (last && last.at >= meta.at && last.done >= last.total) { lines.close(); return 0; }
      await db.query(`INSERT INTO market SELECT to_timestamp(ts), ccu, games FROM jsonb_to_recordset($1::jsonb) AS r(ts float8, ccu bigint, games int) ON CONFLICT DO NOTHING`,
        [JSON.stringify(meta.market.map(([ts, ccu, games]) => ({ ts, ccu, games })))]);
      continue;
    }
    batch.push(JSON.parse(line) as SeedGame);
    if (batch.length < 1000) continue;
    await importBatch(db, batch, meta);
    done += batch.length; batch = [];
    await mark({ at: meta.at, done, total: meta.games });
    // I giochi arrivano dal più giocato: dopo i primi 3.000 le classifiche sono quasi complete e le stime si correggono subito.
    if (done === 3000) await charts(meta);
    if (aborted()) return done;
  }
  if (!meta) return 0;
  if (batch.length) { await importBatch(db, batch, meta); done += batch.length; }
  await charts(meta);
  await db.exec("ANALYZE universes; ANALYZE universe_stats; ANALYZE samples; ANALYZE ccu_1h; ANALYZE stores");
  await mark({ at: meta.at, done, total: done });
  return done;
}

async function importBatch(db: Db, all: SeedGame[], meta: Meta) {
  await db.tx(async (q) => {
    const added = new Set((await q.query<{ universe_id: number }>(
      `INSERT INTO universes (universe_id, root_place_id, name, creator_id, creator_type, creator_name, genre, genre_l2, price, max_players, created_at, updated_at, favorites, up_votes, down_votes, icon_url, icon_at, discovered_via)
       SELECT id, pl, n, ci, ct, cn, g, g2, pr, mp, cr, up, fav, vu, vd, ic, CASE WHEN ic IS NOT NULL THEN to_timestamp($2::float8) END, 'seed'
       FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, pl bigint, n text, ci bigint, ct text, cn text, g text, g2 text, pr int, mp int, cr timestamptz, up timestamptz, fav bigint, vu bigint, vd bigint, ic text)
       ON CONFLICT DO NOTHING RETURNING universe_id`,
      [JSON.stringify(all.map(({ s: _s, ps: _p, ...g }) => ({ ...g, ci: g.c?.[0], ct: g.c?.[1], cn: g.c?.[2], vu: g.v?.[0], vd: g.v?.[1] }))), meta.at])).map((r) => Number(r.universe_id)));
    const games = all.filter((g) => added.has(g.id));
    if (!games.length) return;

    const samples = games.flatMap((g) => g.s.map(([ts, p, v]) => ({ id: g.id, ts, p, v })));
    const sjson = JSON.stringify(samples), rec = "jsonb_to_recordset($1::jsonb) AS r(id bigint, ts float8, p int, v bigint)";
    await q.query(`INSERT INTO samples (universe_id, ts, playing, visits) SELECT id, to_timestamp(ts), p, v FROM ${rec} ON CONFLICT DO NOTHING`, [sjson]);
    for (const [table, unit] of [["ccu_1h", "hour"], ["ccu_1d", "day"]] as const)
      await q.query(
        `INSERT INTO ${table} (universe_id, bucket, o, h, l, c, sum, n, visits_first, visits_last)
         SELECT id, date_trunc('${unit}', to_timestamp(ts), 'UTC'), (array_agg(p ORDER BY ts))[1], max(p), min(p), (array_agg(p ORDER BY ts DESC))[1], sum(p), count(*), min(v), max(v)
         FROM ${rec} GROUP BY 1, 2 ON CONFLICT DO NOTHING`, [sjson]);

    const stats = games.map((g) => {
      const first = g.s[0], last = g.s.at(-1), active = g.s.findLast((s) => s[1] > 0), top = g.s.reduce<SeedGame["s"][number] | undefined>((a, s) => (a && a[1] >= s[1] ? a : s), undefined);
      return { id: g.id, p: last?.[1], v: last?.[2], at: last?.[0], f: first?.[0], fp: first?.[1], act: active?.[0], n: g.s.length, z: last?.[1] === 0 ? 1 : 0,
        peak: top?.[1], pat: top?.[1] ? top[0] : null, next: last ? last[0] + nextPollDelay(last[1], 1) / 1000 : 0 };
    });
    await q.query(
      `INSERT INTO universe_stats (universe_id, playing, visits, last_sync_at, first_sample_at, first_playing, last_active_at, sample_count, zero_streak, peak_all, peak_at, next_poll_at)
       SELECT id, p, v, to_timestamp(at), to_timestamp(f), fp, to_timestamp(act), n, z, peak, to_timestamp(pat), to_timestamp(next)
       FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, p int, v bigint, at float8, f float8, fp int, act float8, n int, z int, peak int, pat float8, next float8) ON CONFLICT DO NOTHING`, [JSON.stringify(stats)]);
    const stores = games.filter((g) => g.ps).map((g) => ({ id: g.id, passes: g.ps, median: medianPrice(g.ps!.map((p) => p[1])), at: g.pt }));
    await q.query(`INSERT INTO stores SELECT id, passes, median, to_timestamp(at) FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, passes jsonb, median int, at float8) ON CONFLICT DO NOTHING`, [JSON.stringify(stores)]);
    await q.query(`INSERT INTO discovery_queue (kind, key) SELECT DISTINCT ct, ci FROM jsonb_to_recordset($1::jsonb) AS r(ct text, ci bigint) ON CONFLICT DO NOTHING`,
      [JSON.stringify(games.filter((g) => g.c).map((g) => ({ ct: g.c![1], ci: g.c![0] })))]);
    const ids = games.map((g) => g.id);
    await learnWords(q, ids);
    await refreshStats(q, ids, new Date(meta.at * 1000));
  });
}

/** Sostituisce per intero le classifiche. I giochi ignoti al catalogo vanno registrati prima. */
export async function saveCharts(db: Db, lists: { id: string; name: string; ids: number[] }[], at = new Date()): Promise<void> {
  if (!lists.length) return;
  await db.tx(async (q) => {
    await q.query("DELETE FROM chart_ranks");
    await q.query("DELETE FROM chart_lists");
    await q.query(`INSERT INTO chart_lists SELECT id, name, pos, $2::timestamptz FROM jsonb_to_recordset($1::jsonb) AS r(id text, name text, pos int)`,
      [JSON.stringify(lists.map((l, pos) => ({ id: l.id, name: l.name, pos }))), at.toISOString()]);
    await q.query(
      `INSERT INTO chart_ranks SELECT s, k, u FROM jsonb_to_recordset($1::jsonb) AS r(s text, k int, u bigint) JOIN universes ON universe_id=u ON CONFLICT DO NOTHING`,
      [JSON.stringify(lists.flatMap((l) => l.ids.map((u, i) => ({ s: l.id, k: i + 1, u }))))]);
    await applyEarningOrder(q);
  });
}
