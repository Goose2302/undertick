import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir, getDb } from "../db.ts";
import { getSource } from "../sources/index.ts";
import { enqueueUniverses, ingestBatch } from "../ingest/ingest.ts";
import { OpenCloudClient, OpenCloudError, looksLikeCookie, type AnalyticsClient } from "./client.ts";
import { officialSales, type OfficialSales } from "./sales.ts";
import { officialReport, type OfficialReport } from "./metrics.ts";

export const SESSION_COOKIE = "undertick_link";
export const SESSION_DAYS = 30;
const g = globalThis as unknown as { __ocClient?: AnalyticsClient; __ocCache?: Map<string, { at: number; value: Promise<OfficialReport> }>; __ocSales?: Map<string, { at: number; value: Promise<OfficialSales> }> };
const client = () => (g.__ocClient ??= new OpenCloudClient());
const cache = () => (g.__ocCache ??= new Map()), sales = () => (g.__ocSales ??= new Map());

function secret(): Buffer {
  const env = process.env.UNDERTICK_SECRET;
  if (env) {
    if (env.length < 32) throw new OpenCloudError(503, "UNDERTICK_SECRET must be at least 32 characters long");
    return createHash("sha256").update(env).digest();
  }
  // In locale la chiave di cifratura nasce da sola. Su un server condiviso deve sceglierla chi lo gestisce.
  if (process.env.DATABASE_URL) throw new OpenCloudError(503, "The server is not set up to store keys: set UNDERTICK_SECRET before connecting accounts in production");
  const file = path.join(dataDir(), "secret");
  if (!existsSync(file)) { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 }); }
  return createHash("sha256").update(readFileSync(file)).digest();
}
export function seal(text: string, key = secret()): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(sealed: string, key = secret()): string {
  const b = Buffer.from(sealed, "base64"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
}
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

const ids_ = (g: { id: number }[]) => g.map((x) => x.id);
export interface LinkInfo { keyName: string; userId: number; createdAt: string }
type LinkRow = { session_hash: string; key_cipher: string; key_name: string; roblox_user_id: number; created_at: string };

async function find(session: string | undefined): Promise<LinkRow | null> {
  if (!session) return null;
  const db = await getDb();
  return (await db.query<LinkRow>("SELECT * FROM links WHERE session_hash=$1 AND expires_at > now()", [hash(session)]))[0] ?? null;
}

export async function createLink(rawKey: string): Promise<{ session: string; extraScopes: string[]; games: number }> {
  const key = rawKey.trim();
  if (looksLikeCookie(key)) throw new OpenCloudError(400, "This is the .ROBLOSECURITY cookie: it gives full access to your account. We do not use it and it was not saved. If you pasted it anywhere else, sign out of all sessions on Roblox. This page needs an Open Cloud API key");
  const info = await client().introspect(key);
  if (!info.enabled || info.expired) throw new OpenCloudError(400, "The key is disabled or expired. Regenerate it in the Creator Hub");
  if (!info.hasAnalytics) throw new OpenCloudError(400, "The key is missing the universe.analytics:read permission. Add the universe-analytics system and try again");

  // Giochi dell'utente e dei gruppi di cui è proprietario. I giochi privati si aggiungono per ID.
  const src = getSource();
  const groups = await src.ownedGroups(info.userId).catch(() => []);
  const lists = await Promise.all([src.gamesByCreator("User", info.userId).then(ids_).catch(() => []), ...groups.slice(0, 20).map((id) => src.gamesByCreator("Group", id).then(ids_).catch(() => []))]);
  const ids = [...new Set([...info.universeIds, ...lists.flat()])].slice(0, 500);

  const session = randomBytes(32).toString("base64url"), db = await getDb();
  await enqueueUniverses(db, ids, "manual", { pin: true });
  await db.tx(async (q) => {
    await q.query(`INSERT INTO links (session_hash, key_cipher, key_name, roblox_user_id, has_analytics, expires_at) VALUES ($1,$2,$3,$4,true, now() + make_interval(days => $5::int))`,
      [hash(session), seal(key), info.name, info.userId, SESSION_DAYS]);
    await q.query(`INSERT INTO link_universes SELECT $1, x::bigint FROM jsonb_array_elements_text($2::jsonb) x ON CONFLICT DO NOTHING`, [hash(session), JSON.stringify(ids)]);
  });
  return { session, extraScopes: info.extraScopes, games: ids.length };
}

export async function removeLink(session: string | undefined): Promise<void> {
  if (session) await (await getDb()).query("DELETE FROM links WHERE session_hash=$1", [hash(session)]);
}

export async function linkedGames(session: string | undefined): Promise<{ link: LinkInfo; ids: number[] } | null> {
  const row = await find(session);
  if (!row) return null;
  const ids = await (await getDb()).query<{ universe_id: number }>("SELECT universe_id FROM link_universes WHERE session_hash=$1", [row.session_hash]);
  return { link: { keyName: row.key_name, userId: Number(row.roblox_user_id), createdAt: new Date(row.created_at).toISOString() }, ids: ids.map((r) => Number(r.universe_id)) };
}

/** Aggiunge un gioco per ID. Prima verifica che la chiave possa leggerne le analytics. */
export async function addLinkedGame(session: string | undefined, id: number): Promise<void> {
  const row = await find(session);
  if (!row) throw new OpenCloudError(401, "Connect a key first");
  const end = new Date(), start = new Date(end.getTime() - 7 * 86_400_000);
  await client().query(unseal(row.key_cipher), Number(row.roblox_user_id), id, { metric: "DailyActiveUsers", granularity: "OneDay", startTime: start.toISOString(), endTime: end.toISOString() });
  const db = await getDb();
  await enqueueUniverses(db, [id], "manual", { pin: true });
  await db.query("INSERT INTO link_universes VALUES ($1,$2) ON CONFLICT DO NOTHING", [row.session_hash, id]);
  await getSource().fetchGames([id]).then((s) => (s.length ? ingestBatch(db, [id], s) : undefined)).catch(() => {});
}

/** La chiave della sessione, solo se quel gioco è tra quelli collegati. */
async function owned(session: string | undefined, id: number): Promise<LinkRow> {
  const row = await find(session);
  if (!row) throw new OpenCloudError(401, "Connect a key first");
  const own = await (await getDb()).query("SELECT 1 FROM link_universes WHERE session_hash=$1 AND universe_id=$2", [row.session_hash, id]);
  if (!own.length) throw new OpenCloudError(404, "This game is not connected to this key");
  return row;
}
function cached<T>(map: Map<string, { at: number; value: Promise<T> }>, k: string, ttl: number, make: () => Promise<T>): Promise<T> {
  const hit = map.get(k);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  for (const [key, v] of map) if (Date.now() - v.at > ttl) map.delete(key);
  const value = make();
  map.set(k, { at: Date.now(), value });
  value.catch(() => map.delete(k));
  return value;
}

export async function reportFor(session: string | undefined, id: number): Promise<OfficialReport> {
  const row = await owned(session, id);
  return cached(cache(), `${row.session_hash}:${id}`, 30 * 60_000, () => officialReport(client(), unseal(row.key_cipher), Number(row.roblox_user_id), id));
}

/** Vendite vere delle ultime 48 ore. I nomi che Roblox non manda si cercano nel listino già letto. */
export async function salesFor(session: string | undefined, id: number): Promise<OfficialSales> {
  const row = await owned(session, id);
  return cached(sales(), `${row.session_hash}:${id}`, 5 * 60_000, async () => {
    const s = await officialSales(client(), unseal(row.key_cipher), Number(row.roblox_user_id), id);
    const names = new Map((await (await getDb()).query<{ item_id: number; name: string }>("SELECT item_id, name FROM items WHERE universe_id=$1", [id])).map((i) => [String(i.item_id), i.name]));
    return { ...s, products: s.products.map((p) => ({ ...p, name: p.name || names.get(p.key.match(/\d+$/)?.[0] ?? "") || p.key || "Unnamed item" })) };
  });
}
