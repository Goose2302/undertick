import type { Db } from "./db.ts";
import { AGES, ALIVE, GROWN, REACHES, TENDED_DAYS, type LifeCell } from "../lib/lifespan.ts";
import type { Lifespan, LifeGame } from "../lib/types.ts";

const TOP = 6;
const band = (x: string, steps: readonly number[]) => `(${steps.map((s) => `(${x} >= ${s})::int`).join(" + ")})`;
/**
 * I giochi con almeno un milione di visite, contati per sottogenere, età, visite, giocatori e aggiornamento recente.
 * L'età è quella all'ultima lettura. I giocatori sono la media dell'ultimo giorno letto, così l'ora non decide chi è vivo.
 */
export async function lifespan(db: Db): Promise<Lifespan> {
  const base = `SELECT u.universe_id, u.name, u.icon_url, NULLIF(u.genre_l2, '') AS sub, u.genre, u.created_at, u.updated_at, s.playing, s.visits, s.last_sync_at, COALESCE(s.avg24, s.playing) AS ccu,
      extract(epoch FROM s.last_sync_at - u.created_at)::float8 / 86400 AS age
    FROM universe_stats s JOIN universes u USING (universe_id) WHERE u.gone_at IS NULL AND s.playing IS NOT NULL AND s.visits >= ${REACHES[0]} AND s.last_sync_at > u.created_at`;
  const [counts, top] = await Promise.all([
    db.query<{ sub: string | null; genre: string | null; age: number; reach: number; size: number; tended: number; games: number }>(
      `WITH g AS (${base}) SELECT sub, genre, ${band("age", AGES.slice(0, -1).map((a) => a.to))} AS age, ${band("visits", REACHES.slice(1))} AS reach, ${band("ccu", ALIVE)} AS size,
         COALESCE(updated_at > last_sync_at - interval '${TENDED_DAYS} days', false)::int AS tended, count(*)::int AS games FROM g GROUP BY 1, 2, 3, 4, 5, 6`),
    db.query<Record<string, string | number | null>>(
      `WITH g AS (${base}), r AS (SELECT g.*, row_number() OVER (PARTITION BY sub ORDER BY playing DESC, universe_id) AS pos FROM g WHERE age >= ${AGES[GROWN[0] - 1]!.to} AND playing >= ${ALIVE[1]})
       SELECT * FROM r WHERE pos <= ${TOP} ORDER BY playing DESC, universe_id`),
  ]);
  // Un sottogenere può comparire sotto più generi: vale quello con più giochi.
  const genres = new Map<string, Map<string, number>>();
  for (const r of counts) if (r.sub) { const m = genres.get(r.sub) ?? new Map<string, number>(); genres.set(r.sub, m); m.set(r.genre ?? "", (m.get(r.genre ?? "") ?? 0) + Number(r.games)); }
  const names = [...genres.keys()].sort(), at = new Map(names.map((n, i) => [n, i])), sum = new Map<string, LifeCell>();
  for (const r of counts) {
    const key = [r.sub ? at.get(r.sub)! : -1, Number(r.age), Number(r.reach), Number(r.size), Number(r.tended) as 0 | 1] as const, old = sum.get(key.join());
    if (old) old[5] += Number(r.games); else sum.set(key.join(), [...key, Number(r.games)]);
  }
  const iso = (v: string | number | null | undefined) => (v ? new Date(v).toISOString() : null);
  return {
    themes: names.map((name) => ({ name, genre: [...genres.get(name)!].sort((a, b) => b[1] - a[1])[0]![0] })), cells: [...sum.values()],
    top: top.map((r): LifeGame => ({ id: Number(r.universe_id), name: String(r.name || `Game ${r.universe_id}`), icon: (r.icon_url as string | null) || null, theme: r.sub ? at.get(String(r.sub))! : -1, playing: Number(r.playing), createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at), lastSyncAt: iso(r.last_sync_at)! })),
  };
}
