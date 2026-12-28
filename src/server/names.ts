import { z } from "zod";
import type { Db } from "./db.ts";
import { gamesByIds } from "./queries.ts";
import { commonWords, matchName, nameIndex, type NameIndex } from "../lib/names.ts";
import { MIN_PLAYERS, STARTED_VISITS } from "../lib/success.ts";
import type { NameCheck, NameWords } from "../lib/types.ts";

const KEEP_MS = 5 * 60_000;
const kept = new WeakMap<Db, { at: number; index: Promise<NameIndex> }>();

async function read(db: Db): Promise<NameIndex> {
  const rows = await db.query<{ universe_id: number; name: string; playing: number | null; started: boolean }>(
    `SELECT u.universe_id, u.name, s.playing, COALESCE(s.visits >= ${STARTED_VISITS} AND s.playing IS NOT NULL AND u.created_at > now() - interval '90 days', false) AS started
     FROM universes u JOIN universe_stats s USING (universe_id) WHERE u.gone_at IS NULL AND u.name <> '' ORDER BY s.playing DESC NULLS LAST, u.universe_id`);
  return nameIndex(rows.map((r) => ({ id: Number(r.universe_id), name: r.name, playing: r.playing, started: r.started, hit: r.started && (r.playing ?? 0) >= MIN_PLAYERS })));
}
/** Rileggere tutti i nomi a ogni lettera scritta sarebbe uno spreco: l'indice resta in memoria per qualche minuto. */
function index(db: Db): Promise<NameIndex> {
  const old = kept.get(db);
  if (old && Date.now() - old.at < KEEP_MS) return old.index;
  const next = { at: Date.now(), index: read(db) };
  kept.set(db, next); next.index.catch(() => { if (kept.get(db) === next) kept.delete(db); });
  return next.index;
}

export async function nameWords(db: Db): Promise<NameWords> {
  const ix = await index(db), words = commonWords(ix), ids = [...new Set(words.flatMap((w) => w.top))];
  const icons = new Map((await db.query<{ universe_id: number; name: string; icon_url: string | null }>(
    "SELECT universe_id, name, icon_url FROM universes WHERE universe_id IN (SELECT x::bigint FROM jsonb_array_elements_text($1::jsonb) x)", [JSON.stringify(ids)]))
    .map((r) => [Number(r.universe_id), { id: Number(r.universe_id), name: r.name, icon: r.icon_url || null }]));
  return { games: ix.games.length, started: ix.started, hits: ix.hits, words: words.map((w) => ({ ...w, top: w.top.flatMap((id) => icons.get(id) ?? []) })) };
}

export const nameParams = z.object({ name: z.string().trim().min(1).max(80) });
export async function nameCheck(db: Db, { name }: z.infer<typeof nameParams>): Promise<NameCheck> {
  const m = matchName(await index(db), name), ids = [...m.same, ...m.close];
  const rows = new Map((ids.length ? await gamesByIds(db, ids, "24h") : []).map((g) => [g.id, g]));
  const of = (list: number[]) => list.flatMap((id) => rows.get(id) ?? []);
  return { same: of(m.same), sameTotal: m.sameTotal, close: of(m.close), closeTotal: m.closeTotal, words: m.words.map(({ word, games, started, hits }) => ({ word, games, started, hits })) };
}
