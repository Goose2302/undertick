import { z } from "zod";
import type { Db } from "./db.ts";
import { pastVisits, visitsPerBucket, type PastPlayers, type PastVisits } from "../lib/past.ts";
import { TF } from "../lib/timeframes.ts";
import { placeFromLink } from "../lib/roblox-link.ts";
import type { Basis } from "../lib/revenue.ts";
import { MIN_PLAYERS, MIN_KNOWN_GROWTH, MIN_STARTED, MIN_THEME_GAMES, STARTED_VISITS, successScore, themeScores, type Parts } from "../lib/success.ts";
import { parseKey, type CreatorKey } from "../lib/studio.ts";
import { HIT_PLAYERS, READ_DAYS } from "../lib/launch.ts";
import { KINDS, kindOf, middle, MIN_PASS_GAMES, MIN_SHOPS, MISSING_SHARE, PASS_SIZES, priceStats, shopOffers, whereIs, type KindKey, type Offer } from "../lib/passes.ts";
import { TIMEFRAMES, type Activity, type ActivityRow, type ChartList, type CreatorPage, type CreatorProfile, type ExplorerPage, type ExplorerRow, type GameDetail, type GameEvent, type GameItems, type GenreRow, type ItemChange, type MapGame, type ShopItem, type Home, type Launches, type Overview, type PassCheck, type PassKindRow, type PassKindUsual, type PassPrices, type Point, type Series, type Timeframe, type ThemeRow, type Trending, type TrendRow } from "../lib/types.ts";

export const explorerParams = z.object({
  q: z.string().trim().max(80).default(""),
  tier: z.enum(["all", "live", "big", "zero", "dormant", "dead", "low", "mid", "high"]).default("all"),
  like: z.coerce.number().int().min(0).max(100).default(0),
  age: z.enum(["any", "new", "30d", "1y", "old"]).default("any"),
  upd: z.enum(["any", "7d", "30d", "90d", "stale"]).default("any"),
  fmt: z.enum(["any", "s", "m", "l"]).default("any"),
  genre: z.string().max(60).default(""),
  creator: z.string().regex(/^((User|Group):\d{1,15})?$/).default(""),
  tf: z.enum(TIMEFRAMES).default("24h"),
  sort: z.enum(["playing", "delta", "visits", "vday", "revenue", "rating", "age", "updated", "name", "peak", "earned"]).default("playing"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ExplorerParams = z.infer<typeof explorerParams>;

// Nelle prime 24 ore di raccolta si confronta con la lettura più vecchia disponibile, e la riga dice da quando.
const SHORT = "s.d_24h IS NULL AND s.base_at > now() - interval '30 hours'";
const DELTA: Record<Timeframe, string> = {
  "24h": `CASE WHEN ${SHORT} THEN s.d_base ELSE s.d_24h END`, "7d": "s.d_7d", "30d": "s.d_30d", "6m": "s.d_6m", "12m": "s.d_12m", ALL: "s.d_all",
};
const deltaCols = (tf: Timeframe) => `${DELTA[tf]} AS delta, ${tf === "24h" ? `CASE WHEN ${SHORT} THEN s.base_at END` : "NULL::timestamptz"} AS delta_from`;
const DORMANT = `s.playing=0 AND s.first_sample_at < now() - interval '7 days' AND (s.last_active_at IS NULL OR s.last_active_at < now() - interval '7 days')`;
const DEAD = `s.playing=0 AND s.first_sample_at < now() - interval '30 days' AND (s.last_active_at IS NULL OR s.last_active_at < now() - interval '30 days') AND u.updated_at < now() - interval '180 days'`;
const TIER_SQL = {
  live: "s.playing > 0", big: "s.playing >= 1000", zero: "s.playing=0", dormant: DORMANT, dead: DEAD,
  low: "s.playing BETWEEN 1 AND 999", mid: "s.playing BETWEEN 1000 AND 9999", high: "s.playing >= 10000",
};
const AGE_SQL = {
  new: "u.created_at > now() - interval '30 days'", "30d": "u.created_at BETWEEN now() - interval '1 year' AND now() - interval '30 days'",
  "1y": "u.created_at BETWEEN now() - interval '3 years' AND now() - interval '1 year'", old: "u.created_at < now() - interval '3 years'",
};
const UPD_SQL = {
  "7d": "u.updated_at > now() - interval '7 days'", "30d": "u.updated_at > now() - interval '30 days'",
  "90d": "u.updated_at > now() - interval '90 days'", stale: "u.updated_at < now() - interval '180 days'",
};
const FMT_SQL = { s: "u.max_players <= 10", m: "u.max_players BETWEEN 11 AND 30", l: "u.max_players > 30" };

const COLS = `u.universe_id, u.root_place_id, u.name, u.creator_name, u.creator_type, u.creator_id, u.icon_url, u.genre, u.genre_l2, u.max_players, u.price, u.favorites, u.created_at, u.updated_at,
  s.playing, s.visits, s.visits_day, s.last_sync_at, s.first_sample_at, s.like_ratio, s.avg24, s.peak_all, s.peak_at, k.players AS k_players, k.at_least, k.since::text AS k_since, k.until::text AS k_until, k.source AS k_source, k.url AS k_url, s.rev_low, s.rev_mid, s.rev_high, s.rev_conf, s.rev_factor, s.earned_low, s.earned_mid, s.earned_high, s.earned_pace, s.earned_day, p.median,
  CASE WHEN s.playing IS NULL THEN 'unknown' WHEN ${DEAD} THEN 'dead' WHEN ${DORMANT} THEN 'dormant' WHEN s.playing=0 THEN 'zero' ELSE 'live' END AS activity`;
const FROM = "FROM universe_stats s JOIN universes u USING (universe_id) LEFT JOIN stores p USING (universe_id) LEFT JOIN known_peaks k USING (universe_id)";
const PEAK = "GREATEST(s.peak_all, k.players)"; // GREATEST ignora i NULL

/** Per l'ordine ogni gioco parte da 200 voti all'88%, la media di tutti i voti del catalogo: un 100% con due voti non passa davanti a un 98% con un milione. */
const RATING = "CASE WHEN s.like_ratio IS NOT NULL THEN (COALESCE(u.up_votes,0) + 176) / (COALESCE(u.up_votes,0) + COALESCE(u.down_votes,0) + 200.0) END";

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
const text = (v: unknown) => (v as string | null) || null;
/** Appena Undertick legge un numero più alto, il record è suo. */
function peakOf(r: Record<string, unknown>): Pick<ExplorerRow, "peak" | "peakSeen" | "peakSeenAt" | "record"> {
  const seen = num(r.peak_all), known = num(r.k_players), record = known !== null && known > (seen ?? 0);
  return { peak: record ? known : seen, peakSeen: seen, peakSeenAt: iso(r.peak_at),
    record: record ? { players: known, atLeast: Boolean(r.at_least), since: String(r.k_since), until: String(r.k_until), source: String(r.k_source), url: String(r.k_url) } : null };
}
function toRow(r: Record<string, unknown>): ExplorerRow {
  return {
    id: Number(r.universe_id), placeId: num(r.root_place_id), name: text(r.name) ?? `Game ${r.universe_id}`, creator: text(r.creator_name),
    by: r.creator_type && r.creator_id !== null ? { type: r.creator_type as CreatorKey["type"], id: Number(r.creator_id) } : null,
    icon: text(r.icon_url), genre: text(r.genre), sub: text(r.genre_l2), maxPlayers: num(r.max_players), price: num(r.price), favorites: num(r.favorites),
    createdAt: iso(r.created_at), updatedAt: iso(r.updated_at), firstSampleAt: iso(r.first_sample_at), lastSyncAt: iso(r.last_sync_at),
    playing: num(r.playing), visits: num(r.visits), visitsDay: num(r.visits_day), like: num(r.like_ratio), avg24: num(r.avg24), ...peakOf(r),
    delta: num(r.delta), deltaFrom: iso(r.delta_from), activity: r.activity as Activity,
    rev: r.rev_mid === null ? null : { low: Number(r.rev_low), mid: Number(r.rev_mid), high: Number(r.rev_high), basis: Number(r.rev_conf) as Basis, factor: num(r.rev_factor) },
    earned: r.earned_mid === null ? null : { low: Number(r.earned_low), mid: Number(r.earned_mid), high: Number(r.earned_high), pace: num(r.earned_pace), day: num(r.earned_day) },
    passMedian: num(r.median), spark: [],
  };
}

async function attachSparks(db: Db, rows: ExplorerRow[], tf: Timeframe) {
  if (!rows.length) return;
  const { table, sec, n } = TF[tf].spark;
  const now = Math.floor(Date.now() / 1000);
  // L'ultimo intervallo è quello in corso, allineato al bucket della tabella sorgente.
  const unit = table === "ccu_1d" ? 86_400 : table === "ccu_1h" ? 3600 : sec;
  const raw = table === "samples", col = raw ? "ts" : "bucket";
  const end = Math.floor(now / unit) * unit + unit;
  const start = end - n * sec;
  const pts = await db.query<{ universe_id: number; i: number; v: number }>(
    `SELECT universe_id, floor((extract(epoch FROM ${col})::float8 - $2::float8) / $3::float8)::int AS i, ${raw ? "avg(playing)" : "(sum(sum)/sum(n))"}::float8 AS v
     FROM ${table} WHERE universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x) AND ${col} >= to_timestamp($2::float8)
     GROUP BY 1, 2`, [JSON.stringify(rows.map((r) => r.id)), start, sec]);
  const byId = new Map(rows.map((r) => [r.id, (r.spark = Array<number | null>(n).fill(null))]));
  for (const p of pts) if (p.i >= 0 && p.i < n) byId.get(Number(p.universe_id))![p.i] = Number(p.v);
  // Stessa scala temporale per tutte le righe, a partire dallo storico più vecchio della pagina.
  const from = pts.reduce((m, p) => Math.min(m, Math.max(0, p.i)), n - 2);
  for (const r of rows) r.spark = r.spark.slice(from);
}

function select(p: ExplorerParams) {
  const where: string[] = ["u.gone_at IS NULL"];
  const args: unknown[] = [];
  const arg = (v: unknown) => `$${args.push(v)}`;
  const place = placeFromLink(p.q);
  if (place) where.push(`u.root_place_id = ${arg(place)}::bigint`);
  else if (p.q) {
    const id = /^\d{4,}$/.test(p.q) ? arg(p.q) : null;
    const like = arg(`%${p.q.replace(/[\\%_]/g, "\\$&")}%`);
    where.push(`(u.name ILIKE ${like} OR u.creator_name ILIKE ${like}${id ? ` OR u.universe_id=${id}::bigint OR u.root_place_id=${id}::bigint` : ""})`);
  } else where.push("s.playing IS NOT NULL"); // senza ricerca, i giochi mai campionati stanno nel contatore "in attesa"
  if (p.tier !== "all") where.push(TIER_SQL[p.tier]);
  if (p.like) where.push(`s.like_ratio >= ${arg(p.like)}::int`);
  if (p.age !== "any") where.push(AGE_SQL[p.age]);
  if (p.upd !== "any") where.push(UPD_SQL[p.upd]);
  if (p.fmt !== "any") where.push(FMT_SQL[p.fmt]);
  if (p.creator) { const [type, id] = p.creator.split(":"); where.push(`u.creator_type = ${arg(type)}::text AND u.creator_id = ${arg(id)}::bigint`); }
  if (p.genre) where.push(`u.genre = ${arg(p.genre)}::text`);
  const cond = where.join(" AND ");
  const delta = DELTA[p.tf];
  const col = { playing: "s.playing", delta, visits: "s.visits", vday: "s.visits_day", revenue: "s.rev_mid", rating: RATING, age: "u.created_at", updated: "u.updated_at", name: "lower(u.name)", peak: PEAK, earned: "s.earned_mid" }[p.sort];
  // Finché manca lo storico la variazione è vuota per tutti: allora contano i giocatori, non il numero del gioco.
  const then = p.sort === "delta" ? "s.playing DESC NULLS LAST, " : "";
  return { cond, args, arg, order: `${col} ${p.dir === "asc" ? "ASC" : "DESC"} NULLS LAST, ${then}s.universe_id` };
}

export async function explorer(db: Db, p: ExplorerParams): Promise<ExplorerPage> {
  const { cond, args, arg, order } = select(p), filterArgs = [...args];
  const [rows, count] = await Promise.all([
    db.query(`SELECT ${COLS}, ${deltaCols(p.tf)} ${FROM} WHERE ${cond} ORDER BY ${order} LIMIT ${arg(p.limit)} OFFSET ${arg(p.offset)}`, args),
    db.query<{ n: number }>(`SELECT count(*)::int AS n ${FROM} WHERE ${cond}`, filterArgs),
  ]);
  const out = rows.map(toRow);
  await attachSparks(db, out, p.tf);
  const total = Number(count[0]?.n ?? 0);
  return { rows: out, total, nextOffset: p.offset + out.length < total && out.length ? p.offset + out.length : null };
}

/** Le stesse righe dell'elenco, fino a 5.000, per un foglio di calcolo. */
export async function exportCsv(db: Db, p: ExplorerParams): Promise<string> {
  const { cond, args, order } = select(p);
  const rows = (await db.query(`SELECT ${COLS}, ${deltaCols(p.tf)} ${FROM} WHERE ${cond} ORDER BY ${order} LIMIT 5000`, args)).map(toRow);
  const cell = (v: string | number | null) => {
    if (v === null) return "";
    if (typeof v === "number") return String(Math.round(v * 100) / 100);
    return `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`; // un nome che inizia con "=" non deve diventare una formula
  };
  const head = ["universe_id", "name", "creator", "genre", "subgenre", "players", `change_${p.tf.toLowerCase()}_pct`, "visits_total", "visits_per_day", "like_pct", "favorites", "est_revenue_day_usd_low", "est_revenue_day_usd_mid", "est_revenue_day_usd_high", "created", "updated", "last_read", "roblox_url", "peak_players", "peak_from", "peak_to", "peak_source", "est_earned_since_release_usd_low", "est_earned_since_release_usd_mid", "est_earned_since_release_usd_high"];
  const body = rows.map((r) => [r.id, r.name, r.creator, r.genre, r.sub, r.playing, r.delta, r.visits, r.visitsDay, r.like, r.favorites, r.rev?.low ?? null, r.rev?.mid ?? null, r.rev?.high ?? null, r.createdAt, r.updatedAt, r.lastSyncAt, r.placeId ? `https://www.roblox.com/games/${r.placeId}` : null, r.peak, r.record?.since ?? r.peakSeenAt, r.record?.until ?? r.peakSeenAt, r.peak === null ? null : r.record ? `${r.record.source}${r.record.atLeast ? " (at least)" : ""}` : "Undertick", r.earned?.low ?? null, r.earned?.mid ?? null, r.earned?.high ?? null].map(cell).join(","));
  return `\ufeff${[head.join(","), ...body].join("\r\n")}\r\n`;
}

export const mapParams = z.object({ by: z.enum(["playing", "revenue", "visits"]).default("playing"), genre: z.string().max(60).default("") });
/** I 120 giochi più grandi per la metrica scelta, con solo ciò che serve a disegnare la mappa. */
export async function mapGames(db: Db, p: z.infer<typeof mapParams>): Promise<MapGame[]> {
  const col = { playing: "s.playing", revenue: "s.rev_mid", visits: "s.visits_day" }[p.by];
  const rows = await db.query<Record<string, string | number | null>>(
    `SELECT u.universe_id, u.name, u.icon_url, u.genre, s.playing, s.visits_day, s.rev_mid, ${DELTA["24h"]} AS delta ${FROM}
     WHERE u.gone_at IS NULL AND ${col} > 0 AND ($1::text = '' OR u.genre = $1::text) ORDER BY ${col} DESC LIMIT 120`, [p.genre]);
  return rows.map((r) => ({ id: Number(r.universe_id), name: text(r.name) ?? `Game ${r.universe_id}`, icon: text(r.icon_url), genre: text(r.genre), playing: Number(r.playing ?? 0), visitsDay: Number(r.visits_day ?? 0), rev: Number(r.rev_mid ?? 0), delta: num(r.delta) }));
}

/** Domanda e concorrenza per genere o sottogenere. "Nuovi" sono i giochi usciti negli ultimi 12 mesi. */
export async function genreStats(db: Db, by: "genre" | "sub"): Promise<GenreRow[]> {
  const rows = await db.query<Record<string, string | number | null>>(
    `WITH g AS (
       SELECT ${by === "sub" ? "u.genre_l2" : "u.genre"} AS name, s.playing, s.rev_mid, p.median, u.created_at > now() - interval '1 year' AS fresh,
         row_number() OVER (PARTITION BY ${by === "sub" ? "u.genre_l2" : "u.genre"} ORDER BY s.playing DESC) AS pos ${FROM} WHERE u.gone_at IS NULL AND s.playing IS NOT NULL)
     SELECT name, count(*)::int AS games, count(*) FILTER (WHERE playing >= 10)::int AS active, count(*) FILTER (WHERE playing >= 1000)::int AS hits, sum(playing)::float8 AS playing, COALESCE(sum(rev_mid),0)::float8 AS rev,
       COALESCE(sum(playing) FILTER (WHERE pos <= 3),0)::float8 AS top3, COALESCE(sum(playing) FILTER (WHERE fresh),0)::float8 AS fresh, count(*) FILTER (WHERE fresh AND playing >= 1000)::int AS new_hits,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY median) FILTER (WHERE playing >= 100)::float8 AS median
     FROM g WHERE name IS NOT NULL AND name <> '' GROUP BY 1 HAVING count(*) >= 20 AND sum(playing) > 0 ORDER BY sum(playing) DESC`);
  return rows.map((r) => ({
    name: String(r.name), games: Number(r.games), active: Number(r.active), hits: Number(r.hits), playing: Number(r.playing), rev: Number(r.rev),
    topShare: Number(r.top3) / Number(r.playing) * 100, newShare: Number(r.fresh) / Number(r.playing) * 100, newHits: Number(r.new_hits), passMedian: num(r.median),
  }));
}

export const trendingParams = z.object({ genre: z.string().max(60).default(""), theme: z.string().max(60).default(""), age: z.enum(["any", "30d", "1y"]).default("any") });
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
/** Temi in ordine di voto. La crescita è una mediana perché un solo gioco enorme non faccia sembrare di tendenza tutto il tema, ed è rispetto al gioco tipico di Roblox, così l'ora del giorno non conta. `scored` è già in ordine di voto. */
function themes(scored: TrendRow[], rates: Map<string, { started: number; hits: number }>): ThemeRow[] {
  const by = new Map<string, TrendRow[]>();
  for (const r of scored) if (r.game.sub) by.set(r.game.sub, [...(by.get(r.game.sub) ?? []), r]);
  const all = scored.flatMap((r) => r.game.delta ?? []), typical = all.length ? median(all) : 0;
  const rows = [...by].filter(([, g]) => g.length >= MIN_THEME_GAMES).map(([name, g]) => {
    const growth = g.flatMap((r) => r.game.delta ?? []), started = Number(rates.get(name)?.started ?? 0), hits = Number(rates.get(name)?.hits ?? 0);
    return { name, genre: g[0]!.game.genre ?? "", growth: growth.length >= MIN_KNOWN_GROWTH ? ((100 + median(growth)) / (100 + typical) - 1) * 100 : null, games: g.length, playing: g.reduce((n, r) => n + (r.game.playing ?? 0), 0),
      started, hits, rate: started >= MIN_STARTED ? hits / started * 100 : null, top: g.slice(0, 3).map(({ game }) => ({ id: game.id, name: game.name, icon: game.icon })) };
  });
  const scores = themeScores(rows);
  return rows.map((r, i) => ({ ...r, score: scores[i]! })).sort((a, b) => b.score - a.score || b.playing - a.playing);
}

/** Giochi con almeno 1.000 giocatori, in ordine di punteggio di successo (src/lib/success.ts). I filtri scelgono cosa mostrare, mai con chi si confronta. */
export async function trending(db: Db, p: z.infer<typeof trendingParams>): Promise<Trending> {
  const rank = (x: string, part = "") => `CASE WHEN ${x} IS NOT NULL THEN 100 * percent_rank() OVER (PARTITION BY ${part}${x} IS NULL ORDER BY ${x}) END`;
  const [rows, rates] = await Promise.all([
    db.query<Record<string, unknown>>(
      `WITH g AS (SELECT ${COLS}, ${deltaCols("24h")}, u.created_at AS born, COALESCE(u.up_votes,0) AS ups, COALESCE(u.down_votes,0) AS downs ${FROM} WHERE u.gone_at IS NULL AND s.playing >= ${MIN_PLAYERS}),
       m AS (SELECT sum(ups)::float8 / NULLIF(sum(ups + downs),0) AS avg FROM g),
       v AS (SELECT g.*, CASE WHEN ups + downs > 0 THEN (ups + 200 * m.avg) / (ups + downs + 200) END AS liked,
         CASE WHEN born > now() - interval '30 days' THEN 0 WHEN born > now() - interval '180 days' THEN 1 WHEN born > now() - interval '1 year' THEN 2 WHEN born > now() - interval '3 years' THEN 3 ELSE 4 END AS era FROM g, m)
       SELECT v.*, ${rank("delta")} AS p_growth, ${rank("playing", "era, ")} AS p_age, ${rank("liked")} AS p_likes, ${rank("rev_mid")} AS p_revenue, ${rank("visits_day")} AS p_visits FROM v`),
    db.query<{ name: string; started: number; hits: number }>(
      `SELECT u.genre_l2 AS name, count(*)::int AS started, count(*) FILTER (WHERE s.playing >= ${MIN_PLAYERS})::int AS hits ${FROM}
       WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND u.genre_l2 <> '' AND s.visits >= ${STARTED_VISITS} AND u.created_at > now() - interval '90 days' GROUP BY 1`),
  ]);
  const days = { any: Infinity, "30d": 30, "1y": 365 }[p.age];
  const scored = rows.map((r) => {
    const parts: Parts = { growth: num(r.p_growth), age: num(r.p_age), likes: num(r.p_likes), revenue: num(r.p_revenue), visits: num(r.p_visits) };
    return { game: toRow(r), parts, ...successScore(parts) };
  }).sort((a, b) => b.score - a.score || (b.game.playing ?? 0) - (a.game.playing ?? 0));
  const all = scored.filter((r) => (!p.genre || r.game.genre === p.genre) && (!p.theme || r.game.sub === p.theme) && (days === Infinity || (r.game.createdAt !== null && Date.now() - Date.parse(r.game.createdAt) < days * 86_400_000)));
  const top = all.slice(0, 50);
  await attachSparks(db, top.map((r) => r.game), "24h");
  return { rows: top, pool: rows.length, matching: all.length, themes: themes(scored, new Map(rates.map((r) => [r.name, r]))) };
}

/** I giochi nuovi per la pagina Launches. L'età è quella all'ultima lettura: un gioco non riletto da settimane non deve sembrare fermo. */
export async function launches(db: Db): Promise<Launches> {
  const rows = await db.query<Record<string, string | number | null>>(
    `WITH g AS (SELECT u.universe_id, u.name, u.icon_url, u.genre, u.genre_l2, s.playing, s.visits, s.last_sync_at, extract(epoch FROM s.last_sync_at - u.created_at)::float8 / 86400 AS age ${FROM}
       WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND s.visits IS NOT NULL AND (s.playing >= ${HIT_PLAYERS} OR s.visits >= ${STARTED_VISITS}))
     SELECT * FROM g WHERE age > 0 AND age <= ${READ_DAYS} ORDER BY visits DESC, universe_id`);
  const out: Launches = { hits: [], rest: [] };
  for (const r of rows) {
    const age = Number(r.age), visits = Number(r.visits), playing = Number(r.playing);
    if (playing >= HIT_PLAYERS) out.hits.push({ id: Number(r.universe_id), name: text(r.name) ?? `Game ${r.universe_id}`, icon: text(r.icon_url), genre: text(r.genre), sub: text(r.genre_l2), playing, age, visits, lastSyncAt: iso(r.last_sync_at)! });
    else out.rest.push([Math.round(age * 100) / 100, visits]);
  }
  return out;
}

export const passParams = z.object({ genre: z.string().max(60).default(""), theme: z.string().max(60).default(""), min: z.coerce.number().int().refine((v) => (PASS_SIZES as readonly number[]).includes(v)).default(1000) });
/** Prezzi dei game pass nei giochi con almeno `min` giocatori. Ogni gioco conta una volta per tipo, con il suo prezzo di mezzo. */
export async function passPrices(db: Db, p: z.infer<typeof passParams>): Promise<PassPrices> {
  const [rows, groups] = await Promise.all([
    db.query<{ universe_id: number; name: string; icon_url: string | null; passes: [string, number][] }>(
      `SELECT u.universe_id, u.name, u.icon_url, p.passes ${FROM} WHERE u.gone_at IS NULL AND s.playing >= $1::int AND p.passes IS NOT NULL AND ($2::text = '' OR u.genre = $2::text) AND ($3::text = '' OR u.genre_l2 = $3::text) ORDER BY s.playing DESC, u.universe_id`, [p.min, p.genre, p.theme]),
    db.query<{ genre: string; sub: string | null; games: number }>(
      `SELECT u.genre, u.genre_l2 AS sub, count(*)::int AS games ${FROM} WHERE u.gone_at IS NULL AND s.playing >= $1::int AND u.genre <> '' AND jsonb_array_length(p.passes) > 0 GROUP BY 1, 2`, [p.min]),
  ]);
  const by = new Map<KindKey | "all", (Offer & { row: (typeof rows)[number] })[]>(), counts: number[] = [], low: number[] = [], high: number[] = [];
  let passes = 0, named = 0;
  for (const row of rows) {
    const prices = row.passes.map(([, price]) => price).filter((price) => price > 0);
    if (!prices.length) continue;
    passes += prices.length; named += row.passes.filter(([name, price]) => price > 0 && kindOf(name)).length;
    counts.push(prices.length); low.push(Math.min(...prices)); high.push(Math.max(...prices));
    for (const [kind, offer] of shopOffers(row.passes)) { const list = by.get(kind); if (list) list.push({ ...offer, row }); else by.set(kind, [{ ...offer, row }]); }
  }
  const kinds = [{ key: "all" as const, label: "All passes" }, ...KINDS].flatMap(({ key, label }): PassKindRow[] => {
    const offers = by.get(key) ?? [], stats = priceStats(offers.map((o) => o.price));
    return stats ? [{ kind: key, label, ...stats, top: offers.slice(0, 4).map(({ row, pass, price }) => ({ id: Number(row.universe_id), name: text(row.name) ?? `Game ${row.universe_id}`, icon: text(row.icon_url), pass, price })) }] : [];
  }).sort((a, b) => Number(b.kind === "all") - Number(a.kind === "all") || b.games - a.games);
  const total = (list: typeof groups, name: (g: (typeof groups)[number]) => string | null) => {
    const sum = new Map<string, number>();
    for (const g of list) { const n = name(g); if (n) sum.set(n, (sum.get(n) ?? 0) + Number(g.games)); }
    return [...sum].filter(([, games]) => games >= MIN_PASS_GAMES).map(([name, games]) => ({ name, games })).sort((a, b) => b.games - a.games);
  };
  return {
    read: rows.length, selling: counts.length, passes, named, shop: counts.length >= MIN_PASS_GAMES ? { count: middle(counts), cheapest: middle(low), dearest: middle(high) } : null,
    kinds, genres: total(groups, (g) => g.genre), themes: p.genre ? total(groups.filter((g) => g.genre === p.genre), (g) => g.sub) : [],
  };
}

/** I pass di un gioco accanto a quelli dei giochi simili: prima lo stesso tema, poi lo stesso genere, poi tutti, finché i giochi che vendono pass bastano. Il gioco stesso non conta mai. */
export async function passCheck(db: Db, id: number): Promise<PassCheck | null> {
  const me = (await db.query<{ genre: string | null; sub: string | null; passes: [string, number][] | null; at: string | null }>(
    "SELECT u.genre, u.genre_l2 AS sub, p.passes, p.at FROM universes u LEFT JOIN stores p USING (universe_id) WHERE u.universe_id=$1", [id]))[0];
  if (!me) return null;
  const genre = me.genre && me.genre !== "All" ? me.genre : null, sub = genre ? text(me.sub) : null; // "All" è il valore di Roblox per chi non ha scelto
  const levels = [...(sub ? [[genre, sub, 1000], [genre, sub, 100]] as const : []), ...(genre ? [[genre, null, 1000], [genre, null, 100]] as const : []), [null, null, 1000] as const, [null, null, 100] as const];
  let group: PassCheck["group"] = null;
  const by = new Map<KindKey | "all", (Offer & { id: number; game: string; icon: string | null })[]>();
  for (const [g, t, min] of levels) {
    const rows = await db.query<{ universe_id: number; name: string; icon_url: string | null; passes: [string, number][] }>(
      `SELECT u.universe_id, u.name, u.icon_url, p.passes ${FROM} WHERE u.gone_at IS NULL AND u.universe_id<>$1 AND s.playing >= $2::int AND jsonb_array_length(p.passes) > 0
         AND ($3::text IS NULL OR u.genre = $3::text) AND ($4::text IS NULL OR u.genre_l2 = $4::text) ORDER BY s.playing DESC, u.universe_id`, [id, min, g, t]);
    const shops = rows.map((row) => ({ row, offers: shopOffers(row.passes) })).filter((x) => x.offers.size);
    if (shops.length < MIN_SHOPS) continue;
    group = { theme: t, genre: g, min, games: shops.length, count: middle(shops.map((x) => x.row.passes.filter(([, price]) => price > 0).length)) };
    for (const { row, offers } of shops) for (const [kind, o] of offers) by.set(kind, [...(by.get(kind) ?? []), { ...o, id: Number(row.universe_id), game: text(row.name) ?? `Game ${row.universe_id}`, icon: text(row.icon_url) }]);
    break;
  }
  const usual = new Map(KINDS.flatMap(({ key, label }): [KindKey, PassKindUsual][] => {
    const offers = by.get(key) ?? [], s = priceStats(offers.map((o) => o.price));
    return s && group ? [[key, { kind: key, label, games: s.games, share: s.games / group.games * 100, low: s.low, mid: s.mid, high: s.high }]] : [];
  }));
  const mine = (me.passes ?? []).filter(([, price]) => price > 0).sort((a, b) => b[1] - a[1]), sold = new Set(mine.map(([name]) => kindOf(name)));
  return {
    at: iso(me.at), group,
    passes: mine.map(([name, price]) => {
      const kind = kindOf(name), u = (kind && usual.get(kind)) || null;
      return { name, price, kind: KINDS.find((k) => k.key === kind)?.label ?? null, usual: u, where: u && whereIs(price, u) };
    }),
    // Senza un listino letto non sappiamo cosa manca.
    missing: !me.at ? [] : [...usual.values()].filter((u) => u.share >= MISSING_SHARE && !sold.has(u.kind)).sort((a, b) => b.share - a.share).slice(0, 5)
      .map((u) => { const o = by.get(u.kind)![0]!; return { ...u, example: { id: o.id, name: o.game, icon: o.icon, pass: o.pass, price: o.price } }; }),
  };
}

/** Giochi veri con una stima vicina alla cifra data, per dare un metro al calcolatore. */
export async function nearRevenue(db: Db, usd: number): Promise<ExplorerRow[]> {
  const rows = (await db.query(`SELECT ${COLS}, ${deltaCols("24h")} ${FROM} WHERE u.gone_at IS NULL AND s.rev_mid > 0.01 AND s.playing > 0 ORDER BY abs(ln(s.rev_mid) - ln($1::float8)), s.universe_id LIMIT 5`, [usd])).map(toRow);
  await attachSparks(db, rows, "24h");
  return rows.sort((a, b) => b.rev!.mid - a.rev!.mid);
}

export const idList = z.string().max(4000).regex(/^\d{1,15}(,\d{1,15})*$/).transform((s) => [...new Set(s.split(",").map(Number))].slice(0, 200));

export const creatorParams = z.object({
  q: z.string().trim().max(80).default(""), sort: z.enum(["playing", "revenue", "visits", "games"]).default("playing"),
  offset: z.coerce.number().int().min(0).max(100_000).default(0), limit: z.coerce.number().int().min(1).max(100).default(50),
});
/** Classifica dei creator: somma dei loro giochi nel catalogo. */
export async function creators(db: Db, p: z.infer<typeof creatorParams>): Promise<CreatorPage> {
  const by = { playing: "playing", revenue: "mid", visits: "visits", games: "games" }[p.sort];
  const rows = await db.query<Record<string, string | number | null>>(
    `WITH c AS (
       SELECT u.creator_type, u.creator_id, max(u.creator_name) AS name, count(*)::int AS games, COALESCE(sum(s.playing),0)::float8 AS playing, COALESCE(sum(s.visits_day),0)::float8 AS visits,
         COALESCE(sum(s.rev_low),0)::float8 AS low, COALESCE(sum(s.rev_mid),0)::float8 AS mid, COALESCE(sum(s.rev_high),0)::float8 AS high, (array_agg(u.universe_id ORDER BY s.playing DESC))[1] AS top
       FROM universes u JOIN universe_stats s USING (universe_id)
       WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND u.creator_id IS NOT NULL AND u.creator_name IS NOT NULL AND ($1::text = '' OR u.creator_name ILIKE $2) GROUP BY 1, 2)
     SELECT c.*, count(*) OVER ()::int AS total, t.name AS top_name, t.icon_url AS top_icon FROM c JOIN universes t ON t.universe_id=c.top
     ORDER BY ${by} DESC, playing DESC, creator_id LIMIT $3 OFFSET $4`, [p.q, `%${p.q.replace(/[\\%_]/g, "\\$&")}%`, p.limit, p.offset]);
  const total = Number(rows[0]?.total ?? 0);
  return {
    total, nextOffset: p.offset + rows.length < total && rows.length ? p.offset + rows.length : null,
    rows: rows.map((r) => ({ id: Number(r.creator_id), type: r.creator_type as "User" | "Group", name: String(r.name), games: Number(r.games), playing: Number(r.playing), visitsDay: Number(r.visits),
      rev: { low: Number(r.low), mid: Number(r.mid), high: Number(r.high) }, top: { id: Number(r.top), name: text(r.top_name) ?? `Game ${r.top}`, icon: text(r.top_icon) } })),
  };
}

export const profileKeys = z.string().max(80).transform((s, ctx) => {
  const keys = s.split(",").map(parseKey);
  if (keys.length > 2 || keys.some((k) => !k)) { ctx.addIssue({ code: "custom", message: "creator" }); return z.NEVER; }
  return keys as CreatorKey[];
});
/** Tutti i giochi letti di un creator, dal più giocato. Null se non ne abbiamo nessuno. */
export async function creatorProfile(db: Db, { type, id }: CreatorKey): Promise<CreatorProfile | null> {
  const [rows, state, place] = await Promise.all([
    db.query(`SELECT ${COLS}, ${deltaCols("24h")} ${FROM} WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND u.creator_type=$1::text AND u.creator_id=$2::bigint ORDER BY s.playing DESC, s.visits DESC NULLS LAST, u.universe_id LIMIT 1000`, [type, id]),
    // Preso in carico da meno di mezzo minuto vuol dire che la risposta di Roblox sta arrivando.
    db.query<{ waiting: number; checking: boolean | null }>(
      `SELECT (SELECT count(*)::int FROM universes u JOIN universe_stats s USING (universe_id) WHERE u.gone_at IS NULL AND s.playing IS NULL AND u.creator_type=$1::text AND u.creator_id=$2::bigint) AS waiting,
         (SELECT next_at <= now() OR next_at > now() + interval '14 days' - interval '30 seconds' FROM discovery_queue WHERE kind=$1::text AND key=$2::bigint) AS checking`, [type, id]),
    db.query<{ place: number; of: number }>(
      `WITH c AS (SELECT u.creator_type AS t, u.creator_id AS i, sum(s.playing) AS n FROM universes u JOIN universe_stats s USING (universe_id)
         WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND u.creator_id IS NOT NULL AND u.creator_name IS NOT NULL GROUP BY 1, 2)
       SELECT count(*) FILTER (WHERE n > (SELECT n FROM c WHERE t=$1::text AND i=$2::bigint))::int + 1 AS place, count(*)::int AS of FROM c`, [type, id]),
  ]);
  if (!rows.length) return null;
  const games = rows.map(toRow);
  return { type, id, name: games.find((g) => g.creator)?.creator ?? `${type} ${id}`, place: Number(place[0]!.place), of: Number(place[0]!.of), waiting: Number(state[0]!.waiting), checking: state[0]!.checking === true, games };
}

/** Cosa è successo ai giochi indicati negli ultimi 14 giorni: aggiornamenti, boom, cambi di nome e di listino. */
export async function activity(db: Db, ids: number[]): Promise<ActivityRow[]> {
  const rows = await db.query<{ at: string; id: number; game: string; kind: ActivityRow["kind"]; item: string | null; payload: Record<string, unknown> | null; old_price: number | null; new_price: number | null }>(
    `WITH ids AS (SELECT x::bigint AS id FROM jsonb_array_elements_text($1::jsonb) x)
     SELECT a.*, u.name AS game FROM (
       SELECT ts AS at, universe_id AS id, kind, NULL::text AS item, payload, NULL::bigint AS old_price, NULL::bigint AS new_price FROM events WHERE universe_id IN (SELECT id FROM ids) AND ts > now() - interval '14 days'
       UNION ALL SELECT at, universe_id, change, name, NULL::jsonb, old_price, new_price FROM item_changes WHERE universe_id IN (SELECT id FROM ids) AND at > now() - interval '14 days'
     ) a JOIN universes u ON u.universe_id=a.id ORDER BY a.at DESC LIMIT 80`, [JSON.stringify(ids)]);
  return rows.map((r) => ({
    at: iso(r.at)!, id: Number(r.id), game: r.game, kind: r.kind, item: r.item,
    from: r.kind === "rename" ? String(r.payload?.from ?? "") : num(r.old_price), to: r.kind === "rename" ? String(r.payload?.to ?? "") : r.kind === "breakout" ? num(r.payload?.playing) : num(r.new_price),
  }));
}

export async function gamesByIds(db: Db, ids: number[], tf: Timeframe): Promise<ExplorerRow[]> {
  const rows = await db.query(
    `SELECT ${COLS}, ${deltaCols(tf)} ${FROM}
     WHERE u.universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x) ORDER BY s.playing DESC NULLS LAST`, [JSON.stringify(ids)]);
  const out = rows.map(toRow);
  await attachSparks(db, out, tf);
  return out;
}

/** Quello che si sa di prima della nostra prima lettura. Un picco conta solo se la fonte dà il giorno preciso e la cifra esatta. */
async function past(db: Db, id: number, from: number, createdAt: number | null): Promise<{ pastPlayers: PastPlayers[]; pastVisits: PastVisits[] }> {
  const own = (await db.query<{ t: number | null; v: number | null }>(
    `SELECT extract(epoch FROM s.first_sample_at)::float8 AS t, (SELECT visits_first FROM ccu_1d d WHERE d.universe_id=s.universe_id ORDER BY bucket LIMIT 1) AS v FROM universe_stats s WHERE s.universe_id=$1`, [id]))[0];
  const end = own?.t ?? Date.now() / 1000, first = num(own?.v);
  const old = (await db.query<{ t: number; playing: number | null; visits: number | null; source: string; url: string }>(
    `SELECT extract(epoch FROM ts)::float8 AS t, playing, visits, source, url FROM past_readings WHERE universe_id=$1 AND ts < to_timestamp($2::float8) ORDER BY ts`, [id, end]))
    .map((r) => ({ t: Number(r.t), players: num(r.playing), visits: num(r.visits), source: r.source, url: r.url }));
  const peaks = await db.query<{ t: number; players: number; source: string; url: string }>(
    `SELECT extract(epoch FROM since::timestamptz)::float8 AS t, players, source, url FROM known_peaks WHERE universe_id=$1 AND since=until AND NOT at_least AND since < to_timestamp($2::float8)`, [id, end]);
  const players = [...old.flatMap(({ t, players, source, url }) => (players === null ? [] : [{ t, players, record: false, source, url }])),
    ...peaks.map((k) => ({ t: Number(k.t), players: Number(k.players), record: true, source: k.source, url: k.url }))];
  const totals = [...(createdAt !== null && createdAt < end ? [{ t: createdAt, visits: 0, source: null, url: null }] : []),
    ...old.flatMap(({ t, visits, source, url }) => (visits === null ? [] : [{ t, visits, source, url }])),
    ...(first !== null ? [{ t: end, visits: first, source: null, url: null }] : [])];
  return { pastPlayers: players.filter((p) => p.t >= from).sort((a, b) => a.t - b.t), pastVisits: pastVisits(totals, from) };
}

export async function series(db: Db, id: number, tf: Timeframe): Promise<Series | null> {
  const head = (await db.query<{ name: string; first_sample_at: string | null; created_at: string | null }>(
    `SELECT u.name, s.first_sample_at, u.created_at FROM universes u JOIN universe_stats s USING (universe_id) WHERE u.universe_id=$1`, [id]))[0];
  if (!head) return null;
  const spec = TF[tf];
  const now = Date.now() / 1000;
  const from = spec.days === null ? 0 : now - spec.days * 86_400;
  const first = (await db.query<{ t: number | null }>(`SELECT extract(epoch FROM min(bucket))::float8 AS t FROM ccu_1d WHERE universe_id=$1`, [id]))[0]?.t ?? null;
  // Su ALL, oltre due anni di storico si passa a un punto a settimana.
  const bucketSec = tf === "ALL" && first !== null && now - first > 730 * 86_400 ? 7 * 86_400 : spec.bucketSec;
  const raw = spec.table === "samples";
  const t = raw ? "ts" : "bucket";
  // Ora dell'ultima lettura: esatta sui campioni, altrimenti a metà dell'ultima ora letta. Oltre 120 giorni le ore non ci sono più e vale mezzogiorno.
  const seen = raw ? "max(ts)" : spec.table === "ccu_1h" ? "max(bucket) + interval '30 minutes'"
    : "max(COALESCE((SELECT max(h.bucket) + interval '30 minutes' FROM ccu_1h h WHERE h.universe_id=x.universe_id AND h.bucket >= x.bucket AND h.bucket < x.bucket + interval '1 day'), x.bucket + interval '12 hours'))";
  const agg = raw ? `max(playing) AS max, avg(playing)::float8 AS avg, max(visits) AS v` : `max(h) AS max, (sum(sum)/sum(n))::float8 AS avg, max(visits_last) AS v`;
  const rows = await db.query<{ t: number; max: number; avg: number; v: number | null; seen: number }>(
    `SELECT extract(epoch FROM date_bin(make_interval(secs => $3::float8), ${t}, timestamptz '2001-01-01 00:00:00+00'))::float8 AS t, extract(epoch FROM ${seen})::float8 AS seen, ${agg}
     FROM ${spec.table} x WHERE universe_id=$1 AND ${t} >= to_timestamp($2::float8) GROUP BY 1 ORDER BY 1`, [id, from, bucketSec]);
  const visits = visitsPerBucket(rows.map((r) => ({ seen: Number(r.seen), total: num(r.v) })), bucketSec);
  const points: Point[] = rows.map((r, i) => ({ t: Number(r.t), avg: Number(r.avg), max: Number(r.max), ...visits[i]! }));
  const events = (await db.query<{ t: number; kind: GameEvent["kind"]; payload: Record<string, unknown> }>(
    `SELECT extract(epoch FROM ts)::float8 AS t, kind, payload FROM events WHERE universe_id=$1 AND ts >= to_timestamp($2::float8) ORDER BY ts DESC LIMIT 200`, [id, from])).reverse();
  const createdAt = head.created_at ? new Date(head.created_at).getTime() / 1000 : null;
  const before = raw ? { pastPlayers: [], pastVisits: [] } : await past(db, id, from, createdAt);
  return {
    ...before,
    id, name: head.name, tf, bucketSec, points, events, historyFrom: head.first_sample_at ? new Date(head.first_sample_at).getTime() / 1000 : null,
    requestedFrom: spec.days === null ? createdAt : createdAt === null ? from : Math.max(from, createdAt),
  };
}

export async function overview(db: Db): Promise<Overview> {
  const [t, state, genres, market] = await Promise.all([
    db.query<Record<string, number | string | null>>(
      `SELECT count(*) FILTER (WHERE s.playing IS NOT NULL)::int AS games, count(*) FILTER (WHERE s.playing IS NULL)::int AS pending, COALESCE(sum(s.playing),0)::float8 AS ccu,
         COALESCE(sum(s.visits_day),0)::float8 AS visits_day, count(DISTINCT u.creator_id)::int AS creators,
         count(*) FILTER (WHERE ${TIER_SQL.zero})::int AS zero, count(*) FILTER (WHERE ${DORMANT})::int AS dormant, count(*) FILTER (WHERE ${DEAD})::int AS dead,
         count(*) FILTER (WHERE ${TIER_SQL.low})::int AS low, COALESCE(sum(s.playing) FILTER (WHERE ${TIER_SQL.low}),0)::float8 AS low_ccu,
         count(*) FILTER (WHERE ${TIER_SQL.mid})::int AS mid, COALESCE(sum(s.playing) FILTER (WHERE ${TIER_SQL.mid}),0)::float8 AS mid_ccu,
         count(*) FILTER (WHERE ${TIER_SQL.high})::int AS high, COALESCE(sum(s.playing) FILTER (WHERE ${TIER_SQL.high}),0)::float8 AS high_ccu,
         max(s.last_sync_at) AS last_sync
       FROM universe_stats s JOIN universes u USING (universe_id) WHERE u.gone_at IS NULL`),
    db.query<{ key: string; value: Record<string, unknown>; at: string }>(`SELECT key, value, at FROM worker_state WHERE key IN ('source','seed')`),
    db.query<{ genre: string; games: number; ccu: number; rev: number }>(
      `SELECT u.genre, count(*)::int AS games, COALESCE(sum(s.playing),0)::float8 AS ccu, COALESCE(sum(s.rev_mid),0)::float8 AS rev
       FROM universes u JOIN universe_stats s USING (universe_id) WHERE u.genre IS NOT NULL AND u.gone_at IS NULL GROUP BY 1 ORDER BY 3 DESC LIMIT 40`),
    db.query<{ t: number; ccu: number; games: number }>(`SELECT extract(epoch FROM ts)::float8 AS t, ccu, games FROM market WHERE ts > now() - interval '7 days' ORDER BY ts`),
  ]);
  const r = t[0]!;
  const n = (k: string) => Number(r[k] ?? 0);
  const source = state.find((s) => s.key === "source"), seed = state.find((s) => s.key === "seed")?.value as { done: number; total: number } | undefined;
  return {
    tiers: { zero: { games: n("zero"), ccu: 0 }, low: { games: n("low"), ccu: n("low_ccu") }, mid: { games: n("mid"), ccu: n("mid_ccu") }, high: { games: n("high"), ccu: n("high_ccu") } },
    dormant: n("dormant"), dead: n("dead"), games: n("games"), pending: n("pending"), ccu: n("ccu"), visitsDay: n("visits_day"), creators: n("creators"),
    lastSyncAt: iso(r.last_sync), source: source ? { ok: source.value.ok as boolean, message: source.value.message as string, at: iso(source.at)! } : null,
    seed: seed && seed.done < seed.total ? { done: seed.done, total: seed.total } : null,
    genres: genres.map((g) => ({ name: g.genre, games: Number(g.games), ccu: Number(g.ccu), rev: Number(g.rev) })),
    market: market.map((m) => ({ t: Number(m.t), ccu: Number(m.ccu), games: Number(m.games) })),
  };
}

/** Le quattro liste della panoramica. */
export async function home(db: Db): Promise<Home> {
  const pick = async (where: string, order: string) => {
    const rows = (await db.query(`SELECT ${COLS}, ${deltaCols("24h")} ${FROM} WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND ${where} ORDER BY ${order} LIMIT 10`)).map(toRow);
    await attachSparks(db, rows, "24h");
    return rows;
  };
  const [top, earning, rising, fresh] = await Promise.all([
    pick("true", "s.playing DESC"), pick("s.rev_mid IS NOT NULL", "s.rev_mid DESC"),
    pick(`s.playing >= 1000 AND ${DELTA["24h"]} > 0`, `${DELTA["24h"]} DESC`),
    pick("u.created_at > now() - interval '30 days'", "s.playing DESC"),
  ]);
  return { top, earning, rising, fresh };
}

/** Le classifiche pubblicate da Roblox, con le posizioni originali. */
export async function chartLists(db: Db): Promise<{ id: string; name: string }[]> {
  return (await db.query<{ sort_id: string; name: string }>("SELECT sort_id, name FROM chart_lists ORDER BY pos")).map((r) => ({ id: r.sort_id, name: r.name }));
}
export async function chart(db: Db, id: string, limit = 1000): Promise<ChartList | null> {
  const head = (await db.query<{ name: string; at: string; total: number }>("SELECT name, at, (SELECT count(*)::int FROM chart_ranks JOIN universe_stats USING (universe_id) WHERE sort_id=$1) AS total FROM chart_lists WHERE sort_id=$1", [id]))[0];
  if (!head) return null;
  const raw = await db.query(`SELECT c.rank, ${COLS}, ${deltaCols("24h")} ${FROM} JOIN chart_ranks c USING (universe_id) WHERE c.sort_id=$1 ORDER BY c.rank LIMIT $2::int`, [id, limit]);
  const rows = raw.map((r) => ({ ...toRow(r), rank: Number(r.rank) }));
  await attachSparks(db, rows, "24h");
  return { id, name: head.name, at: iso(head.at)!, total: Number(head.total), rows };
}

export async function gameDetail(db: Db, id: number, tf: Timeframe): Promise<GameDetail | null> {
  const game = (await gamesByIds(db, [id], tf))[0];
  if (!game) return null;
  const [store, ranks, place, similar] = await Promise.all([
    db.query<{ passes: [string, number][]; at: string }>("SELECT passes, at FROM stores WHERE universe_id=$1", [id]),
    db.query<{ sort_id: string; name: string; rank: number }>("SELECT sort_id, l.name, c.rank FROM chart_ranks c JOIN chart_lists l USING (sort_id) WHERE c.universe_id=$1 ORDER BY c.rank, l.pos", [id]),
    db.query<{ playing: number; revenue: number; games: number }>(
      `SELECT count(*) FILTER (WHERE s.playing > $1::int)::int + 1 AS playing, count(*) FILTER (WHERE s.rev_mid > $2::float8)::int + 1 AS revenue, count(*)::int AS games
       FROM universe_stats s JOIN universes u USING (universe_id) WHERE u.gone_at IS NULL AND s.playing IS NOT NULL`, [game.playing ?? 0, game.rev?.mid ?? 0]),
    // Stesso sottogenere, giocatori più vicini in proporzione.
    db.query(`SELECT ${COLS}, ${deltaCols("24h")} ${FROM} WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND u.universe_id<>$1
         AND ${game.sub ? "u.genre_l2" : "u.genre"} = $2::text ORDER BY abs(ln(s.playing+1) - ln($3::float8+1)), s.universe_id LIMIT 6`, [id, game.sub ?? game.genre ?? "", game.playing ?? 0]),
  ]);
  const sim = similar.map(toRow).sort((a, b) => (b.playing ?? 0) - (a.playing ?? 0));
  await attachSparks(db, sim, "24h");
  const p = place[0]!;
  return {
    game, store: store[0] ? { passes: [...store[0].passes].sort((a, b) => b[1] - a[1]), at: iso(store[0].at)! } : null,
    ranks: ranks.map((r) => ({ id: r.sort_id, name: r.name, rank: Number(r.rank) })), place: { playing: Number(p.playing), revenue: Number(p.revenue), games: Number(p.games) }, similar: sim,
  };
}

export async function gameItems(db: Db, id: number): Promise<Omit<GameItems, "failed">> {
  const [items, changes, read] = await Promise.all([
    db.query<{ kind: ShopItem["kind"]; item_id: number; name: string; price: number; created_at: string | null }>(
      "SELECT kind, item_id, name, price, created_at FROM items WHERE universe_id=$1 AND gone_at IS NULL ORDER BY price DESC, item_id", [id]),
    db.query<{ at: string; kind: ShopItem["kind"]; item_id: number; name: string; change: ItemChange["change"]; old_price: number | null; new_price: number | null }>(
      "SELECT * FROM item_changes WHERE universe_id=$1 ORDER BY at DESC, name LIMIT 100", [id]),
    db.query<{ at: string | null; first_at: string | null }>("SELECT at, first_at FROM item_reads WHERE universe_id=$1", [id]),
  ]);
  return {
    items: items.map((i) => ({ kind: i.kind, id: Number(i.item_id), name: i.name, price: Number(i.price), createdAt: iso(i.created_at) })),
    changes: changes.map((c) => ({ at: iso(c.at)!, kind: c.kind, id: Number(c.item_id), name: c.name, change: c.change, old: num(c.old_price), now: num(c.new_price) })),
    at: iso(read[0]?.first_at ? read[0].at : null), since: iso(read[0]?.first_at),
  };
}

/** Posizione di un gioco tra i pari: stesso genere e stesso ordine di grandezza di CCU medio. */
export async function peerBenchmark(db: Db, id: number) {
  const r = (await db.query<Record<string, number | null>>(
    `WITH me AS (SELECT u.genre, s.avg24, s.like_ratio, s.d_30d FROM universes u JOIN universe_stats s USING (universe_id) WHERE universe_id=$1),
     peers AS (SELECT s.avg24, s.like_ratio, s.d_30d FROM universes u JOIN universe_stats s USING (universe_id), me
       WHERE u.genre IS NOT DISTINCT FROM me.genre AND u.universe_id<>$1 AND u.gone_at IS NULL AND s.avg24 IS NOT NULL
         AND CASE WHEN COALESCE(me.avg24,0) < 1 THEN s.avg24 < 1 ELSE s.avg24 BETWEEN me.avg24/10 AND me.avg24*10 END)
     SELECT (SELECT count(*)::int FROM peers) AS n,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY avg24) FROM peers)::float8 AS ccu_median,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY like_ratio) FROM peers)::float8 AS like_median,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY d_30d) FROM peers)::float8 AS d30_median,
       me.avg24, me.like_ratio, me.d_30d FROM me`, [id]))[0];
  if (!r) return null;
  return { peers: Number(r.n), ccu: { me: num(r.avg24), median: num(r.ccu_median) }, like: { me: num(r.like_ratio), median: num(r.like_median) }, d30: { me: num(r.d_30d), median: num(r.d30_median) } };
}
