import type { Db } from "../db.ts";
import type { CatalogSource, StoreItem } from "../sources/types.ts";
import { saveStores } from "./ingest.ts";

type Known = { kind: StoreItem["kind"]; item_id: number; price: number; gone_at: string | null };

/** Confronta il listino con l'ultima lettura e registra novità, cambi di prezzo e ritiri. La prima lettura fa solo da base. */
export async function saveItems(db: Db, id: number, list: StoreItem[], at = new Date()): Promise<void> {
  const items = [...new Map(list.map((i) => [`${i.kind}:${i.id}`, i])).values()], ts = at.toISOString();
  const saved = await db.tx(async (q) => {
    await q.query("INSERT INTO item_reads (universe_id) VALUES ($1) ON CONFLICT DO NOTHING", [id]);
    // Il blocco sulla riga mette in fila pagina e worker quando leggono lo stesso gioco insieme.
    const read = (await q.query<{ first_at: string | null; at: string | null }>("SELECT first_at, at FROM item_reads WHERE universe_id=$1 FOR UPDATE", [id]))[0]!;
    if (read.at && new Date(read.at) >= at) return false;
    const known = await q.query<Known & { name: string }>("SELECT kind, item_id, name, price, gone_at FROM items WHERE universe_id=$1", [id]);
    const before = new Map(known.map((k) => [`${k.kind}:${k.item_id}`, k]));
    const changes: { kind: string; id: number; name: string; change: string; old: number | null; now: number | null }[] = [];
    if (read.first_at) {
      for (const i of items) {
        const b = before.get(`${i.kind}:${i.id}`);
        if (!b || b.gone_at) changes.push({ kind: i.kind, id: i.id, name: i.name, change: "new", old: null, now: i.price });
        else if (Number(b.price) !== i.price) changes.push({ kind: i.kind, id: i.id, name: i.name, change: "price", old: Number(b.price), now: i.price });
      }
      const now = new Set(items.map((i) => `${i.kind}:${i.id}`));
      for (const [key, b] of before) if (!b.gone_at && !now.has(key)) changes.push({ kind: b.kind, id: Number(b.item_id), name: b.name, change: "gone", old: Number(b.price), now: null });
    }
    await q.query("UPDATE items SET gone_at=$2::timestamptz WHERE universe_id=$1 AND gone_at IS NULL", [id, ts]);
    await q.query(
      `INSERT INTO items (universe_id, kind, item_id, name, price, created_at) SELECT $1, kind, id, name, price, "createdAt"
       FROM jsonb_to_recordset($2::jsonb) AS r(kind text, id bigint, name text, price bigint, "createdAt" timestamptz)
       ON CONFLICT (universe_id, kind, item_id) DO UPDATE SET name=EXCLUDED.name, price=EXCLUDED.price, created_at=EXCLUDED.created_at, gone_at=NULL`, [id, JSON.stringify(items)]);
    await q.query(
      `INSERT INTO item_changes SELECT $1, $2::timestamptz, kind, id, name, change, old, now
       FROM jsonb_to_recordset($3::jsonb) AS r(kind text, id bigint, name text, change text, old bigint, now bigint) ON CONFLICT DO NOTHING`, [id, ts, JSON.stringify(changes)]);
    await q.query("UPDATE item_reads SET at=$2::timestamptz, first_at=COALESCE(first_at,$2::timestamptz) WHERE universe_id=$1", [id, ts]);
    return true;
  });
  if (!saved) return;
  // Stessa lettura, stessi prezzi: anche la stima delle revenue si aggiorna.
  await saveStores(db, [{ id, passes: items.filter((i) => i.kind === "pass").map((i) => [i.name, i.price]) }], at);
}

const g = globalThis as unknown as { __itemReads?: Map<number, Promise<void>> };
/** Una sola lettura alla volta per gioco, anche con più schede aperte. */
export function readItems(db: Db, source: CatalogSource, id: number): Promise<void> {
  const running = (g.__itemReads ??= new Map()), now = running.get(id);
  if (now) return now;
  const at = new Date();
  const job = source.items(id).then((items) => saveItems(db, id, items, at)).finally(() => running.delete(id));
  running.set(id, job);
  return job;
}

/** Il prossimo listino da rileggere: ogni ora se qualcuno lo ha guardato da poco, ogni giorno per i giochi sopra i 1.000 giocatori. */
export async function nextItems(db: Db): Promise<number | null> {
  const r = (await db.query<{ universe_id: number }>(
    `SELECT s.universe_id FROM universe_stats s JOIN universes u USING (universe_id) LEFT JOIN item_reads i USING (universe_id)
     WHERE u.gone_at IS NULL AND ((i.viewed_at > now() - interval '14 days' AND (i.at IS NULL OR i.at < now() - interval '1 hour'))
       OR (s.playing >= 1000 AND (i.at IS NULL OR i.at < now() - interval '1 day')))
     ORDER BY (i.viewed_at > now() - interval '14 days') DESC NULLS LAST, s.playing DESC NULLS LAST LIMIT 1`))[0];
  return r ? Number(r.universe_id) : null;
}
