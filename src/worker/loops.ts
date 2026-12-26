import type { Db } from "../server/db.ts";
import type { CatalogSource } from "../server/sources/types.ts";
import { claimDue, enqueueFound, fillEarned, ingestBatch, saveStores } from "../server/ingest/ingest.ts";
import { nextItems, readItems } from "../server/ingest/items.ts";
import { importPast } from "../server/ingest/past.ts";
import { importPeaks } from "../server/ingest/peaks.ts";
import { extraFile, importSeed, saveCharts } from "../server/ingest/seed.ts";

const MIN = 60_000;

/** Avvia i cicli del worker. Ogni ciclo è indipendente: se la scoperta fallisce, il campionamento continua. */
export function startWorker(db: Db, source: CatalogSource): () => Promise<void> {
  const stop = new AbortController();
  const wait = (ms: number) => new Promise<void>((resolve) => {
    if (stop.signal.aborted) return resolve();
    const done = () => { clearTimeout(t); stop.signal.removeEventListener("abort", done); resolve(); };
    const t = setTimeout(done, ms);
    stop.signal.addEventListener("abort", done);
  });
  const report = (ok: boolean, message: string) => db.query(
    `INSERT INTO worker_state (key, value, at) VALUES ('source', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, at=now()`,
    [JSON.stringify({ ok, message })]).catch(() => {});
  const msg = (e: unknown) => {
    const err = e as Error & { cause?: { code?: string } };
    return err?.cause?.code ? `${err.message} (${err.cause.code})` : (err?.message ?? String(e));
  };

  async function loop(name: string, step: () => Promise<number>, onError = 30_000) {
    let fails = 0;
    while (!stop.signal.aborted) {
      let pause: number;
      try { pause = await step(); fails = 0; }
      catch (e) {
        if (stop.signal.aborted) return;
        fails++;
        console.error(`[worker:${name}] ${msg(e)}`);
        if (name === "campionamento") await report(false, msg(e)); // gli altri cicli non fermano i dati live
        pause = Math.min(onError * 2 ** (fails - 1), 10 * MIN);
      }
      await wait(pause);
    }
  }

  let turn = 0;
  const poll = async () => {
    const ids = await claimDue(db, 50, turn++ % 4 === 3);
    if (!ids.length) return 5000;
    const games = await source.fetchGames(ids);
    // Una risposta vuota per un lotto grande è più probabilmente un guasto che 50 giochi rimossi insieme.
    if (!games.length && ids.length >= 10) throw new Error("empty response for a whole batch, data ignored");
    await ingestBatch(db, ids, games);
    await report(true, `last batch: ${games.length} games`);
    return 0; // la distanza tra richieste la impone il client HTTP
  };

  const charts = async () => {
    const lists = await source.charts();
    const added = await enqueueFound(db, lists.flatMap((l) => l.games), "explore");
    await saveCharts(db, lists.map((l) => ({ id: l.id, name: l.name, ids: l.games.map((g) => g.id) })));
    if (added) console.log(`[worker:classifiche] ${added} giochi nuovi`);
    return 10 * MIN;
  };

  const creators = async () => {
    const next = (await db.query<{ kind: "User" | "Group"; key: number }>(
      `UPDATE discovery_queue q SET next_at = now() + interval '14 days'
       FROM (SELECT kind, key FROM discovery_queue WHERE next_at <= now() ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) d
       WHERE q.kind=d.kind AND q.key=d.key RETURNING q.kind, q.key`))[0];
    if (!next) return 30_000;
    await enqueueFound(db, await source.gamesByCreator(next.kind, Number(next.key)), "creator");
    return 0;
  };

  /** Cerca su Roblox le parole più frequenti nei nomi già noti: ogni gioco trovato porta parole nuove. */
  const search = async () => {
    const next = (await db.query<{ word: string }>(
      `UPDATE search_words w SET next_at = now() + interval '21 days'
       FROM (SELECT word FROM search_words WHERE next_at <= now() ORDER BY seen DESC LIMIT 1 FOR UPDATE SKIP LOCKED) d WHERE w.word=d.word RETURNING w.word`))[0];
    if (!next) return MIN;
    await enqueueFound(db, await source.search(next.word, 5), "search");
    return 5000;
  };

  const passes = async () => {
    const rows = await db.query<{ universe_id: number }>(
      `SELECT s.universe_id FROM universe_stats s LEFT JOIN stores p USING (universe_id) JOIN universes u USING (universe_id)
       WHERE u.gone_at IS NULL AND (p.at IS NULL OR p.at < now() - CASE WHEN s.playing >= 1000 THEN interval '2 days' ELSE interval '10 days' END) AND s.playing > 0
       ORDER BY (p.at IS NOT NULL), s.playing DESC LIMIT 20`);
    if (!rows.length) return 5 * MIN;
    const out = [];
    for (const r of rows) out.push({ id: Number(r.universe_id), passes: await source.passes(Number(r.universe_id)) });
    await saveStores(db, out);
    return 0;
  };

  const items = async () => {
    const id = await nextItems(db);
    if (id === null) return MIN;
    try { await readItems(db, source, id); }
    catch (e) {
      // Rimanda questo gioco, così un listino illeggibile non blocca la fila.
      await db.query("INSERT INTO item_reads (universe_id, at) VALUES ($1, now()) ON CONFLICT (universe_id) DO UPDATE SET at=now()", [id]);
      throw e;
    }
    return 0;
  };

  const icons = async () => {
    const ids = (await db.query<{ universe_id: number }>(
      `SELECT universe_id FROM universes JOIN universe_stats s USING (universe_id) WHERE gone_at IS NULL AND (icon_at IS NULL OR icon_at < now() - interval '7 days')
       ORDER BY (icon_url IS NOT NULL), s.playing DESC NULLS LAST LIMIT 100`)).map((r) => Number(r.universe_id));
    if (!ids.length) return MIN;
    const got = await source.icons(ids);
    await db.query(
      `UPDATE universes u SET icon_url=COALESCE(r.url, u.icon_url), icon_at=now() FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, url text) WHERE u.universe_id=r.id`,
      [JSON.stringify(ids.map((id) => ({ id, url: got.get(id) ?? null })))]);
    return 2000;
  };

  /** Somma dei giocatori nei giochi sopra 1.000. Si salva solo se quasi tutti sono stati letti da poco. */
  const market = async () => {
    await db.query(
      `INSERT INTO market SELECT now(), sum(playing), count(*) FROM universe_stats WHERE playing >= 1000
       HAVING count(*) > 0 AND count(*) FILTER (WHERE last_sync_at > now() - interval '40 minutes') >= count(*) * 0.9 ON CONFLICT DO NOTHING`);
    return 10 * MIN;
  };

  const maintenance = async () => {
    // Con TimescaleDB la retention è una policy del database. Altrimenti si cancella qui, a blocchi.
    const ts = await db.query(`SELECT 1 FROM pg_extension WHERE extname='timescaledb'`);
    if (!ts.length) {
      for (const [table, col, keep] of [["samples", "ts", "14 days"], ["ccu_1h", "bucket", "120 days"], ["market", "ts", "400 days"]] as const) {
        for (;;) {
          const gone = await db.query(
            `DELETE FROM ${table} WHERE ctid = ANY(ARRAY(SELECT ctid FROM ${table} WHERE ${col} < now() - interval '${keep}' LIMIT 20000)) RETURNING 1`);
          if (gone.length < 20_000 || stop.signal.aborted) break;
        }
      }
    }
    await db.query("DELETE FROM item_changes WHERE at < now() - interval '400 days'");
    await db.query("DELETE FROM links WHERE expires_at < now()");
    return 60 * MIN;
  };

  const running = (async () => {
    // Prima il catalogo di partenza, poi la raccolta: così l'ordine delle letture parte dai giochi più giocati.
    try {
      const n = await importSeed(db, undefined, () => stop.signal.aborted);
      if (n) console.log(`[worker] catalogo di partenza: ${n} giochi`);
      const more = await importSeed(db, extraFile(), () => stop.signal.aborted, "extra");
      if (more) console.log(`[worker] giochi aggiunti dopo: ${more}`);
      // Solo a catalogo completo: un gioco messo in coda da qui non verrebbe più importato con il suo storico.
      if (!stop.signal.aborted) { await importPeaks(db); await importPast(db); }
      await fillEarned(db, () => stop.signal.aborted);
    } catch (e) { console.error("[worker] catalogo di partenza non importato:", msg(e)); }
    await Promise.all([
      loop("campionamento", poll), loop("classifiche", charts, MIN), loop("creator", creators), loop("ricerca", search), loop("game pass", passes), loop("listini", items),
      loop("icone", icons), loop("mercato", market), loop("manutenzione", maintenance, 5 * MIN),
    ]);
  })();
  return async () => { stop.abort(); await Promise.race([running, new Promise((r) => setTimeout(r, 5000))]); };
}
