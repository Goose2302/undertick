import type { Db, Queryable } from "../db.ts";
import type { FoundGame, GameSnapshot, Pass } from "../sources/types.ts";
import type { LiveMessage } from "../../lib/types.ts";
import { ageInDays, averageDay, earnedSinceRelease, earningAtRank, estimateDailyRevenue, medianPrice, RANK_RANGE, underCap, visitsFromPlayers, type Basis } from "../../lib/revenue.ts";
import { BREAKOUT, isBreakout, nextPollDelay, withJitter } from "./planner.ts";

/** Registra id nuovi. Restano "in attesa" finché il primo campione non arriva. */
export async function enqueueUniverses(q: Queryable, ids: number[], via: string, opts: { pin?: boolean } = {}): Promise<number> {
  const clean = [...new Set(ids)].filter((x) => Number.isSafeInteger(x) && x > 0);
  if (!clean.length) return 0;
  const json = JSON.stringify(clean);
  const added = await q.query(
    `INSERT INTO universes (universe_id, discovered_via) SELECT x::bigint, $2 FROM jsonb_array_elements_text($1::jsonb) x
     ON CONFLICT DO NOTHING RETURNING universe_id`, [json, via]);
  await q.query(
    `INSERT INTO universe_stats (universe_id) SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x ON CONFLICT DO NOTHING`, [json]);
  if (opts.pin) {
    await q.query(
      `UPDATE universe_stats SET pinned = true, next_poll_at = LEAST(next_poll_at, now())
       WHERE universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)`, [json]);
  }
  return added.length;
}

/** Sotto questa soglia di giocatori una percentuale è rumore: 2 giocatori che diventano 6 non sono un +200%. */
const MIN_FOR_PCT = 50;

type Prev = { universe_id: number; name: string; updated_at: string | Date | null; avg24: number | null; cov24: number; zero_streak: number; pinned: boolean; first_sample_at: string | null };

/** Giochi trovati da ricerche, classifiche e creator: nome e id bastano per mostrarli e metterli in coda. */
export async function enqueueFound(q: Queryable, games: FoundGame[], via: string): Promise<number> {
  const rows = [...new Map(games.map((g) => [g.id, g])).values()];
  if (!rows.length) return 0;
  const json = JSON.stringify(rows);
  const added = await q.query(
    `INSERT INTO universes (universe_id, root_place_id, name, discovered_via) SELECT id, "placeId", COALESCE(name,''), $2
     FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, "placeId" bigint, name text) ON CONFLICT DO NOTHING RETURNING universe_id`, [json, via]);
  await q.query(`INSERT INTO universe_stats (universe_id) SELECT id FROM jsonb_to_recordset($1::jsonb) AS r(id bigint) ON CONFLICT DO NOTHING`, [json]);
  if (added.length) await learnWords(q, added.map((r) => Number((r as { universe_id: number }).universe_id)));
  return added.length;
}

/** Chi apre la scheda di un creator passa davanti nella fila: così il suo elenco di giochi arriva subito, senza richieste in più verso Roblox. Vale solo per chi è già in catalogo. */
export async function askCreator(q: Queryable, type: "User" | "Group", id: number): Promise<void> {
  await q.query(
    `INSERT INTO discovery_queue AS d (kind, key, next_at) SELECT $1::text, $2::bigint, 'epoch'::timestamptz WHERE EXISTS (SELECT 1 FROM universes WHERE creator_type=$1::text AND creator_id=$2::bigint)
     ON CONFLICT (kind, key) DO UPDATE SET next_at='epoch' WHERE d.next_at <= now() AND d.next_at > 'epoch'`, [type, id]);
}
/** Il prossimo creator di cui leggere l'elenco dei giochi. `asked` se qualcuno sta guardando la sua scheda. */
export async function nextCreator(q: Queryable): Promise<{ type: "User" | "Group"; id: number; asked: boolean } | null> {
  const r = (await q.query<{ kind: "User" | "Group"; key: number; asked: boolean }>(
    `UPDATE discovery_queue q SET next_at = now() + interval '14 days'
     FROM (SELECT kind, key, next_at FROM discovery_queue WHERE next_at <= now() ORDER BY next_at LIMIT 1 FOR UPDATE SKIP LOCKED) d
     WHERE q.kind=d.kind AND q.key=d.key RETURNING q.kind, q.key, d.next_at = 'epoch' AS asked`))[0];
  return r ? { type: r.kind, id: Number(r.key), asked: r.asked } : null;
}
/** I giochi dell'elenco di un creator sono suoi già prima della prima lettura. Se qualcuno li aspetta si leggono per primi. */
export async function saveCreatorGames(q: Queryable, c: { type: "User" | "Group"; id: number; asked: boolean }, games: FoundGame[]): Promise<number> {
  const added = await enqueueFound(q, games, "creator"), ids = JSON.stringify(games.map((g) => g.id));
  await q.query("UPDATE universes SET creator_type=$2, creator_id=$3 WHERE creator_id IS NULL AND universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)", [ids, c.type, c.id]);
  if (c.asked) await q.query("UPDATE universe_stats SET next_poll_at='epoch' WHERE last_sync_at IS NULL AND universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)", [ids]);
  return added;
}

/** Le parole nei nomi dei giochi trovati diventano le prossime ricerche: così il catalogo si allarga da solo. */
export async function learnWords(q: Queryable, ids: number[]): Promise<void> {
  await q.query(
    `INSERT INTO search_words AS t (word, seen)
     SELECT w, count(*)::int FROM universes u, LATERAL regexp_split_to_table(lower(u.name), '[^[:alpha:]]+') w
     WHERE u.universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x) AND length(w) BETWEEN 3 AND 24
       AND w NOT IN ('the','and','for','you','your','with','new','update','game','roblox') GROUP BY w
     ON CONFLICT (word) DO UPDATE SET seen=t.seen+EXCLUDED.seen`, [JSON.stringify(ids)]);
}

/** Salva i prezzi letti dagli store e aggiorna subito le stime che ne dipendono. */
export async function saveStores(db: Db, stores: { id: number; passes: Pass[] }[], at = new Date()): Promise<void> {
  if (!stores.length) return;
  await db.tx(async (q) => {
    await q.query(
      `INSERT INTO stores (universe_id, passes, median, at) SELECT id, passes, median, $2::timestamptz
       FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, passes jsonb, median int)
       ON CONFLICT (universe_id) DO UPDATE SET passes=EXCLUDED.passes, median=EXCLUDED.median, at=EXCLUDED.at`,
      [JSON.stringify(stores.map((s) => ({ ...s, median: medianPrice(s.passes.map((p) => p[1])) }))), at.toISOString()]);
    await refreshRevenue(q, stores.map((s) => s.id));
  });
}

/** Scrive un lotto: anagrafica, campioni, rollup, eventi, coda e statistiche in un'unica transazione. */
export async function ingestBatch(db: Db, requested: number[], games: GameSnapshot[], at = new Date()): Promise<void> {
  const ts = at.toISOString();
  const ids = JSON.stringify(games.map((g) => g.id));
  const live: LiveMessage[] = [];

  await db.tx(async (q) => {
    const prevRows = await q.query<Prev>(
      `SELECT u.universe_id, u.name, u.updated_at, s.avg24, s.cov24, s.zero_streak, s.pinned, s.first_sample_at
       FROM universes u JOIN universe_stats s USING (universe_id)
       WHERE u.universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)`, [ids]);
    const prev = new Map(prevRows.map((r) => [Number(r.universe_id), r]));
    const rows = games.filter((g) => prev.has(g.id));

    if (rows.length) {
      await q.query(
        `UPDATE universes u SET root_place_id=r."rootPlaceId", name=r.name, creator_id=r."creatorId", creator_type=r."creatorType",
           creator_name=r."creatorName", genre=r.genre, genre_l2=r."genreL2", price=r.price, max_players=r."maxPlayers",
           created_at=r."createdAt", updated_at=r."updatedAt", favorites=r.favorites,
           up_votes=COALESCE(r."upVotes",u.up_votes), down_votes=COALESCE(r."downVotes",u.down_votes),
           gone_at=NULL
         FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, "rootPlaceId" bigint, name text, "creatorId" bigint, "creatorType" text,
           "creatorName" text, genre text, "genreL2" text, price int, "maxPlayers" int, "createdAt" timestamptz, "updatedAt" timestamptz,
           favorites bigint, "upVotes" bigint, "downVotes" bigint)
         WHERE u.universe_id=r.id`, [JSON.stringify(rows)]);

      const slim = JSON.stringify(rows.map((g) => ({ id: g.id, p: g.playing, v: g.visits })));
      await q.query(
        `INSERT INTO samples (universe_id, ts, playing, visits)
         SELECT id, $2::timestamptz, p, v FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, p int, v bigint) ON CONFLICT DO NOTHING`, [slim, ts]);
      for (const [table, unit] of [["ccu_1h", "hour"], ["ccu_1d", "day"]] as const) {
        await q.query(
          `INSERT INTO ${table} AS t (universe_id, bucket, o, h, l, c, sum, n, visits_first, visits_last)
           SELECT id, date_trunc('${unit}', $2::timestamptz, 'UTC'), p, p, p, p, p, 1, v, v
           FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, p int, v bigint)
           ON CONFLICT (universe_id, bucket) DO UPDATE SET
             h=GREATEST(t.h, EXCLUDED.h), l=LEAST(t.l, EXCLUDED.l), c=EXCLUDED.c, sum=t.sum+EXCLUDED.sum, n=t.n+1,
             visits_last=EXCLUDED.visits_last`, [slim, ts]);
      }

      const events: { id: number; ts: string; kind: string; payload: object }[] = [];
      const queue = rows.map((g) => {
        const p = prev.get(g.id)!;
        const zero = g.playing === 0 ? p.zero_streak + 1 : 0;
        if (p.first_sample_at && p.updated_at && g.updatedAt && Date.parse(g.updatedAt) > new Date(p.updated_at).getTime() + 1000)
          events.push({ id: g.id, ts: g.updatedAt, kind: "update", payload: {} });
        if (p.first_sample_at && p.name && p.name !== g.name)
          events.push({ id: g.id, ts, kind: "rename", payload: { from: p.name, to: g.name } });
        return { id: g.id, p: g.playing, v: g.visits, zero, next: new Date(at.getTime() + withJitter(nextPollDelay(g.playing, zero, p.pinned))).toISOString() };
      });

      const hot = rows.filter((g) => isBreakout(g.playing, prev.get(g.id)!.avg24, prev.get(g.id)!.cov24));
      if (hot.length) {
        const recent = await q.query<{ universe_id: number }>(
          `SELECT DISTINCT universe_id FROM events WHERE kind='breakout' AND ts > $1::timestamptz
             AND universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($2::jsonb) x)`,
          [new Date(at.getTime() - BREAKOUT.cooldownMs).toISOString(), JSON.stringify(hot.map((g) => g.id))]);
        const cooling = new Set(recent.map((r) => Number(r.universe_id)));
        for (const g of hot) {
          if (cooling.has(g.id)) continue;
          const ratio = g.playing / prev.get(g.id)!.avg24!;
          events.push({ id: g.id, ts, kind: "breakout", payload: { playing: g.playing, ratio } });
          live.push({ type: "breakout", at: at.getTime(), id: g.id, name: g.name, playing: g.playing, ratio });
        }
      }
      if (events.length) {
        await q.query(
          `INSERT INTO events (universe_id, ts, kind, payload) SELECT id, ts, kind, payload
           FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, ts timestamptz, kind text, payload jsonb) ON CONFLICT DO NOTHING`, [JSON.stringify(events)]);
      }

      await q.query(
        `UPDATE universe_stats s SET playing=r.p, visits=r.v, last_sync_at=$2::timestamptz, first_sample_at=COALESCE(s.first_sample_at,$2::timestamptz), first_playing=COALESCE(s.first_playing,r.p),
           last_active_at=CASE WHEN r.p>0 THEN $2::timestamptz ELSE s.last_active_at END, sample_count=s.sample_count+1, zero_streak=r.zero,
           next_poll_at=r.next, peak_all=GREATEST(COALESCE(s.peak_all,0), r.p), peak_at=CASE WHEN r.p > COALESCE(s.peak_all,0) THEN $2::timestamptz ELSE s.peak_at END
         FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, p int, v bigint, zero int, next timestamptz) WHERE s.universe_id=r.id`,
        [JSON.stringify(queue), ts]);

      // Ogni creator visto entra nella coda di espansione.
      await q.query(
        `INSERT INTO discovery_queue (kind, key) SELECT DISTINCT "creatorType", "creatorId"
         FROM jsonb_to_recordset($1::jsonb) AS r("creatorType" text, "creatorId" bigint)
         WHERE "creatorType" IS NOT NULL AND "creatorId" IS NOT NULL ON CONFLICT DO NOTHING`, [JSON.stringify(rows)]);
      await refreshStats(q, rows.map((g) => g.id), at);
      for (let i = 0; i < rows.length; i += 200)
        live.unshift({ type: "ticks", at: at.getTime(), rows: rows.slice(i, i + 200).map((g) => [g.id, g.playing]) });
    }

    // Chiesti ma assenti: rimossi o moderati. Si riprova tra una settimana.
    const got = new Set(games.map((g) => g.id));
    const missing = requested.filter((id) => !got.has(id));
    if (missing.length) {
      const m = JSON.stringify(missing);
      await q.query(`UPDATE universes SET gone_at=COALESCE(gone_at,$2::timestamptz) WHERE universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)`, [m, ts]);
      await q.query(`UPDATE universe_stats SET next_poll_at=$2::timestamptz + interval '7 days' WHERE universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)`, [m, ts]);
    }
  });
  for (const m of live) await db.publish(JSON.stringify(m)); // solo dopo il COMMIT
}

/**
 * Ricalcola medie, delta, visite al giorno e stima revenue per gli id indicati.
 * 24h e 7d confrontano la stessa ora del giorno; 30d, 6m e 12m confrontano medie giornaliere.
 * Se il punto di partenza non esiste il delta resta NULL: la UI mostra "storico in raccolta".
 */
export async function refreshStats(q: Queryable, ids: number[], at = new Date()): Promise<void> {
  if (!ids.length) return;
  const hourAgo = (h: number, tol: number) => `(SELECT b.sum/b.n FROM ccu_1h b WHERE b.universe_id=s.universe_id
      AND b.bucket BETWEEN h0 - interval '${h + tol} hours' AND h0 - interval '${h - tol} hours'
      ORDER BY abs(extract(epoch FROM b.bucket - (h0 - interval '${h} hours'))) LIMIT 1)`;
  const dayAgo = (d: number, tol: number) => `(SELECT b.sum/b.n FROM ccu_1d b WHERE b.universe_id=s.universe_id
      AND b.bucket BETWEEN d0 - interval '${d + tol} days' AND d0 - interval '${d - tol} days'
      ORDER BY abs(extract(epoch FROM b.bucket - (d0 - interval '${d} days'))) LIMIT 1)`;
  const pct = (cur: string, base: string) => `CASE WHEN ${cur} IS NULL OR ${base} IS NULL THEN NULL WHEN GREATEST(${cur}, ${base}) < ${MIN_FOR_PCT} OR ${base}=0 THEN NULL ELSE (${cur}/${base}-1)*100 END`;
  await q.query(
    `WITH p AS (SELECT $2::timestamptz AS now, date_trunc('hour',$2::timestamptz,'UTC') AS h0, date_trunc('day',$2::timestamptz,'UTC') AS d0),
     ids AS (SELECT x::bigint AS id FROM jsonb_array_elements_text($1::jsonb) x),
     m AS (
       SELECT s.universe_id, s.playing, s.visits, s.last_sync_at, a.avg24, a.cov24, v.ts AS vts, v.visits AS v0, v.playing AS p0,
         (SELECT b.sum/b.n FROM ccu_1h b WHERE b.universe_id=s.universe_id AND b.bucket=h0) AS cur,
         ${hourAgo(24, 3)} AS b24, ${hourAgo(168, 3)} AS b7,
         ${dayAgo(30, 1)} AS b30, ${dayAgo(182, 3)} AS b182, ${dayAgo(365, 7)} AS b365,
         (SELECT b.sum/b.n FROM ccu_1d b WHERE b.universe_id=s.universe_id AND b.bucket <= d0 - interval '2 days' ORDER BY b.bucket LIMIT 1) AS ball
       FROM universe_stats s JOIN ids ON ids.id=s.universe_id CROSS JOIN p
       LEFT JOIN LATERAL (
         SELECT avg(b.sum/b.n)::float8 AS avg24, count(*)::int AS cov24
         FROM ccu_1h b WHERE b.universe_id=s.universe_id AND b.bucket > h0 - interval '24 hours' AND b.bucket <= h0
       ) a ON true
       -- Lettura del contatore visite più vicina a 24 ore fa: la finestra vera viene poi riportata a un giorno.
       LEFT JOIN LATERAL (
         SELECT b.ts, b.visits, b.playing FROM samples b WHERE b.universe_id=s.universe_id AND b.visits IS NOT NULL
           AND b.ts <= s.last_sync_at - interval '45 minutes'
         ORDER BY abs(extract(epoch FROM b.ts - (s.last_sync_at - interval '24 hours'))) LIMIT 1
       ) v ON true
     )
     UPDATE universe_stats s SET avg24=m.avg24, cov24=COALESCE(m.cov24,0),
       visits24=CASE WHEN m.last_sync_at - m.vts BETWEEN interval '20 hours' AND interval '28 hours' THEN m.visits - m.v0 END,
       visits_day=CASE WHEN m.vts IS NOT NULL AND m.visits >= m.v0 THEN (m.visits - m.v0) * 86400.0 / extract(epoch FROM m.last_sync_at - m.vts) END,
       visits_basis=CASE WHEN m.vts IS NULL OR m.visits < m.v0 THEN 0 WHEN m.last_sync_at - m.vts >= interval '20 hours' THEN 2 ELSE 1 END,
       like_ratio=CASE WHEN u.up_votes+u.down_votes>0 THEN u.up_votes*100.0/(u.up_votes+u.down_votes) END,
       base_at=m.vts, d_base=${pct("m.playing", "m.p0::float8")},
       d_24h=${pct("m.cur", "m.b24")}, d_7d=${pct("m.cur", "m.b7")}, d_30d=${pct("m.avg24", "m.b30")},
       d_6m=${pct("m.avg24", "m.b182")}, d_12m=${pct("m.avg24", "m.b365")}, d_all=${pct("m.avg24", "m.ball")}
     FROM m JOIN universes u ON u.universe_id=m.universe_id
     WHERE s.universe_id=m.universe_id`,
    [JSON.stringify(ids), at.toISOString()]);
  await refreshRevenue(q, ids);
}

/** Assegna ai giochi in Top Earning la cifra della loro posizione. Va chiamata quando arriva una classifica nuova. */
export async function applyEarningOrder(q: Queryable): Promise<void> {
  const rows = (await q.query<{ universe_id: number; rank: number }>("SELECT universe_id, rank FROM chart_ranks WHERE sort_id='top-earning' ORDER BY rank"))
    .map((r) => ({ id: Number(r.universe_id), f: earningAtRank(Number(r.rank)) }));
  // Il tetto vale solo con una classifica lunga: una risposta parziale abbasserebbe giochi che non c'entrano.
  const cap = rows.length >= 50 ? rows.at(-1)!.f : null;
  await q.query("UPDATE universe_stats SET earn_mid=NULL WHERE earn_mid IS NOT NULL");
  await q.query("UPDATE universe_stats s SET earn_mid=r.f FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, f float8) WHERE s.universe_id=r.id",
    [JSON.stringify(rows)]);
  await q.query(`INSERT INTO worker_state (key, value) VALUES ('earning_cap', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, at=now()`, [JSON.stringify({ cap })]);
  const touched = await q.query<{ universe_id: number }>(
    "SELECT universe_id FROM universe_stats WHERE rev_factor IS NOT NULL OR earn_mid IS NOT NULL OR rev_mid >= $1::float8", [cap === null ? null : cap * 0.3]);
  await refreshRevenue(q, touched.map((r) => Number(r.universe_id)));
}

/** La classifica si legge ogni dieci minuti. Se una lettura la supera di più di un'ora, Undertick era chiuso e quella nuova sta per arrivare. */
const CHART_LATE = 3_600_000;
export async function refreshRevenue(q: Queryable, ids: number[]): Promise<void> {
  const rows = await q.query<{ universe_id: number; playing: number | null; avg24: number | null; visits_day: number | null; visits_basis: Basis | null; median: number | null; genre: string | null; genre_l2: string | null; earn_mid: number | null; visits: number | null; created_at: string | null; pace: number | null; last_sync_at: string | null; earned_day: number | null; earned_days: number | null; earned_day_at: string | null }>(
    `SELECT s.universe_id, s.playing, s.avg24, s.visits_day, s.visits_basis, p.median, u.genre, u.genre_l2, s.earn_mid, s.visits, u.created_at, w.pace, s.last_sync_at, s.earned_day, s.earned_days, s.earned_day_at
     FROM universe_stats s JOIN universes u USING (universe_id) LEFT JOIN stores p USING (universe_id)
     -- Il totale dall'uscita non deve saltare da un giorno all'altro: il ritmo delle visite si misura sulla finestra più lunga che c'è.
     LEFT JOIN LATERAL (
       SELECT (s.visits - b.visits) * 86400.0 / extract(epoch FROM s.last_sync_at - b.ts)::float8 AS pace FROM samples b
       WHERE b.universe_id=s.universe_id AND b.visits <= s.visits AND b.ts BETWEEN s.last_sync_at - interval '14 days' AND s.last_sync_at - interval '20 hours' ORDER BY b.ts LIMIT 1
     ) w ON true
     WHERE s.universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)`, [JSON.stringify(ids)]);
  const cap = (await q.query<{ value: { cap: number | null } }>("SELECT value FROM worker_state WHERE key='earning_cap'"))[0]?.value.cap ?? null;
  const chartAt = (await q.query<{ at: string }>("SELECT at FROM chart_lists WHERE sort_id='top-earning'"))[0]?.at;
  const out = rows.map((r) => {
    const measured = (r.visits_basis ?? 0) > 0 && r.visits_day !== null;
    const ccu = r.avg24 ?? r.playing;
    const visitsDay = measured ? Number(r.visits_day) : ccu === null ? null : visitsFromPlayers(Number(ccu));
    const e = estimateDailyRevenue({ visitsDay, passMedian: r.median, genre: r.genre, sub: r.genre_l2 });
    // In classifica vale la cifra della posizione: non salta quando cambia solo la misura delle visite.
    const ranked = !!e && e.mid > 0 && r.earn_mid !== null;
    const k = !e || e.mid <= 0 ? 1 : ranked ? Number(r.earn_mid) / e.mid : cap === null ? 1 : underCap(e.mid, cap) / e.mid;
    const pace = r.pace === null ? visitsDay : Number(r.pace);
    // Una stima dedotta dai soli giocatori non entra nella media: resterebbe a pesare anche dopo la misura vera.
    // Nemmeno una stima fatta con la classifica di giorni fa: dopo una pausa la prima lettura pesa fino a 7 giorni, e deve usare quella nuova.
    const late = chartAt !== undefined && r.last_sync_at !== null && new Date(r.last_sync_at).getTime() - new Date(chartAt).getTime() > CHART_LATE;
    const now = e && e.mid * k, sure = now !== null && r.last_sync_at !== null && !late && (ranked || measured), had = r.earned_day !== null && r.earned_days !== null && r.earned_day_at !== null;
    const prev = had ? { usd: Number(r.earned_day), days: Number(r.earned_days) } : null;
    const avg = sure ? averageDay(prev, now, had ? (new Date(r.last_sync_at!).getTime() - new Date(r.earned_day_at!).getTime()) / 86_400_000 : 0) : prev;
    const all = earnedSinceRelease({ visits: r.visits === null ? null : Number(r.visits), visitsDay: pace, ageDays: ageInDays(r.created_at), day: avg?.usd ?? now, ranked, passMedian: r.median, genre: r.genre, sub: r.genre_l2 });
    return { id: Number(r.universe_id), al: all?.low ?? null, am: all?.mid ?? null, ah: all?.high ?? null, ap: all && pace, ad: avg?.usd ?? null, aw: avg?.days ?? null, at: sure ? new Date(r.last_sync_at!).toISOString() : r.earned_day_at && new Date(r.earned_day_at).toISOString(), v: visitsDay, lo: e && (ranked ? (e.mid * k) / RANK_RANGE : e.low * k), mid: e && e.mid * k, hi: e && (ranked ? e.mid * k * RANK_RANGE : e.high * k), c: e ? (measured ? r.visits_basis : 0) : null, k: Math.abs(k - 1) < 1e-9 ? null : k };
  });
  await q.query(
    `UPDATE universe_stats s SET visits_day=r.v, visits_basis=r.c, rev_low=r.lo, rev_mid=r.mid, rev_high=r.hi, rev_conf=r.c, rev_factor=r.k, earned_low=r.al, earned_mid=r.am, earned_high=r.ah, earned_pace=r.ap, earned_day=r.ad, earned_days=r.aw, earned_day_at=r.at
     FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, v float8, lo float8, mid float8, hi float8, c smallint, k float8, al float8, am float8, ah float8, ap float8, ad float8, aw float8, at timestamptz) WHERE s.universe_id=r.id`, [JSON.stringify(out)]);
}

/** Riempie i totali dall'uscita per chi aggiorna da una versione che non li aveva: i giochi vuoti si rileggono anche dopo un mese. */
export async function fillEarned(db: Db, aborted = () => false): Promise<number> {
  const ids = (await db.query<{ universe_id: number }>("SELECT universe_id FROM universe_stats WHERE earned_mid IS NULL AND visits IS NOT NULL AND playing IS NOT NULL")).map((r) => Number(r.universe_id));
  for (let i = 0; i < ids.length && !aborted(); i += 2000) await refreshRevenue(db, ids.slice(i, i + 2000));
  return ids.length;
}

/** Prenota fino a 50 giochi scaduti. Un lotto su quattro va ai più arretrati, così i 0 CCU non restano mai indietro. */
export async function claimDue(db: Db, limit: number, oldestFirst: boolean, at = new Date()): Promise<number[]> {
  const order = oldestFirst ? "next_poll_at" : "pinned DESC, playing DESC NULLS LAST, next_poll_at";
  const rows = await db.query<{ universe_id: number }>(
    `UPDATE universe_stats t SET next_poll_at = $2::timestamptz + interval '2 minutes'
     FROM (SELECT universe_id FROM universe_stats WHERE next_poll_at <= $2::timestamptz ORDER BY ${order} LIMIT $1 FOR UPDATE SKIP LOCKED) d
     WHERE t.universe_id=d.universe_id RETURNING t.universe_id`, [limit, at.toISOString()]);
  return rows.map((r) => Number(r.universe_id));
}
