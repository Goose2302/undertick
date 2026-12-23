/**
 * Allarga il catalogo: node_modules/.bin/tsx dev/grow.ts <minuti> [cartella dei riassunti]
 * Parte dal catalogo, lascia lavorare la raccolta vera (stessi limiti verso Roblox), poi scrive:
 *   data/extra.ndjson.gz          i giochi che il catalogo di partenza non ha
 *   <cartella>/AAAA-MM-GG.json    generi, sottogeneri e giochi recenti di successo di oggi
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

process.env.UNDERTICK_DATA ??= mkdtempSync(path.join(tmpdir(), "grow-"));
const minutes = Number(process.argv[2] ?? 40), out = process.argv[3];
const { getDb } = await import("../src/server/db.ts");
const { getSource } = await import("../src/server/sources/index.ts");
const { extraFile, importSeed, seedFile } = await import("../src/server/ingest/seed.ts");
const { ingestBatch } = await import("../src/server/ingest/ingest.ts");
const { genreStats } = await import("../src/server/queries.ts");
const { startWorker } = await import("../src/worker/loops.ts");

const db = await getDb(), day = Math.floor(Date.now() / 86_400_000);
await importSeed(db); await importSeed(db, extraFile(), () => false, "extra");
const count = async () => Number((await db.query<{ n: number }>("SELECT count(*)::int AS n FROM universes"))[0]!.n);
const before = await count();
// Ogni giorno una fetta diversa di parole e creator: in due settimane si fa il giro completo.
await db.query("UPDATE search_words SET next_at = now() + interval '1 day' WHERE abs(hashtext(word)) % 14 <> $1", [day % 14]);
await db.query("UPDATE discovery_queue SET next_at = CASE WHEN abs(hashtext(key::text)) % 14 = $1 THEN now() - random() * interval '1 hour' ELSE now() + interval '1 day' END", [day % 14]);
// Dopo ore di pausa tutto il catalogo risulta da rileggere: qui contano i giochi nuovi e quelli grandi.
await db.query("UPDATE universe_stats SET next_poll_at = now() + interval '1 day' WHERE last_sync_at IS NOT NULL AND playing < 500");
const stop = startWorker(db, getSource());
const end = Date.now() + minutes * 60_000;
while (Date.now() < end) { await new Promise((r) => setTimeout(r, Math.min(60_000, end - Date.now()))); console.log(`${new Date().toISOString()} ${(await count()) - before} trovati`); }
await stop();

// Tutto ciò che è stato trovato va letto almeno una volta, altrimenti non entra nel catalogo.
const source = getSource();
for (;;) {
  const ids = (await db.query<{ id: number }>("SELECT universe_id AS id FROM universe_stats JOIN universes USING (universe_id) WHERE last_sync_at IS NULL AND gone_at IS NULL AND next_poll_at < now() + interval '1 hour' LIMIT 50")).map((r) => Number(r.id));
  if (!ids.length) break;
  try { await ingestBatch(db, ids, await source.fetchGames(ids)); } catch (e) { console.error("lotto saltato:", (e as Error).message); }
  await db.query("UPDATE universe_stats SET next_poll_at = now() + interval '2 days' WHERE universe_id = ANY($1::bigint[]) AND last_sync_at IS NULL", [ids]);
}
for (;;) {
  const ids = (await db.query<{ id: number }>("SELECT universe_id AS id FROM universes JOIN universe_stats USING (universe_id) WHERE icon_at IS NULL AND last_sync_at IS NOT NULL LIMIT 100")).map((r) => Number(r.id));
  if (!ids.length) break;
  const got = await source.icons(ids).catch(() => new Map<number, string>());
  await db.query("UPDATE universes u SET icon_url = r.url, icon_at = now() FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, url text) WHERE u.universe_id = r.id", [JSON.stringify(ids.map((id) => ({ id, url: got.get(id) ?? null })))]);
}

// Il file cresce: le righe di ieri restano com'erano, si aggiungono solo i giochi mai visti.
const known = new Set<number>(), old: string[] = [];
const lines = (f: string) => (existsSync(f) ? gunzipSync(readFileSync(f)).toString("utf8").split("\n").filter(Boolean).slice(1) : []);
for (const l of lines(seedFile())) known.add(JSON.parse(l).id);
for (const l of lines(extraFile())) { known.add(JSON.parse(l).id); old.push(l); }
const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null), num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const rows = await db.query<Record<string, unknown>>(
  `SELECT u.*, s.playing, s.visits, extract(epoch FROM s.last_sync_at)::float8 AS at, p.passes, extract(epoch FROM p.at)::float8 AS pat
   FROM universes u JOIN universe_stats s USING (universe_id) LEFT JOIN stores p USING (universe_id)
   WHERE u.gone_at IS NULL AND s.last_sync_at IS NOT NULL AND u.name <> '' AND (s.playing > 0 OR s.visits >= 1000) ORDER BY s.playing DESC, u.universe_id`);
const fresh = rows.filter((r) => !known.has(Number(r.universe_id))).map((r) => JSON.stringify({
  id: Number(r.universe_id), pl: num(r.root_place_id), n: r.name, c: r.creator_id ? [Number(r.creator_id), r.creator_type, r.creator_name] : null, g: r.genre, g2: r.genre_l2,
  pr: num(r.price), mp: num(r.max_players), cr: iso(r.created_at), up: iso(r.updated_at), fav: num(r.favorites), v: r.up_votes === null ? null : [Number(r.up_votes), Number(r.down_votes ?? 0)], ic: r.icon_url,
  s: [[Math.round(Number(r.at)), Number(r.playing), num(r.visits)]], ps: r.passes ?? null, pt: r.pat ? Math.round(Number(r.pat)) : null }));
if (fresh.length) {
  const all = [...old, ...fresh], at = Math.floor(Date.now() / 1000);
  writeFileSync(extraFile(), gzipSync([JSON.stringify({ v: 1, at, games: all.length, charts: [], market: [] }), ...all].join("\n") + "\n", { level: 9 }));
}
if (out) {
  const games = await db.query(
    `SELECT u.universe_id AS id, u.name, u.genre, u.genre_l2 AS sub, u.created_at, s.playing, s.visits, s.visits_day, s.rev_mid, s.like_ratio FROM universes u JOIN universe_stats s USING (universe_id)
     WHERE u.gone_at IS NULL AND s.playing >= 500 AND s.last_sync_at > now() - interval '3 hours' ORDER BY s.playing DESC`);
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, `${new Date().toISOString().slice(0, 10)}.json`), JSON.stringify({ at: new Date().toISOString(), genres: await genreStats(db, "genre"), subgenres: await genreStats(db, "sub"), games }));
}
console.log(`NUOVI: ${fresh.length} giochi aggiunti, ${known.size + fresh.length} in tutto`);
await db.close(); process.exit(0);
