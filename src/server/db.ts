import { EventEmitter } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export type Row = Record<string, unknown>;
export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  kind: "pglite" | "postgres";
  exec(sql: string): Promise<void>;
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** Bus eventi: in-process con PGlite, LISTEN/NOTIFY con Postgres (worker e web in processi diversi). */
  publish(message: string): Promise<void>;
  subscribe(cb: (message: string) => void): () => void;
  close(): Promise<void>;
}

/** I dati stanno nella cartella dell'utente: aggiornare Undertick non cancella lo storico. */
export const dataDir = () => process.env.UNDERTICK_DATA || path.join(homedir(), ".undertick");
const CHANNEL = "undertick";

async function openPglite(dir: string | null): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { pg_trgm } = await import("@electric-sql/pglite/contrib/pg_trgm");
  if (dir) mkdirSync(path.dirname(dir), { recursive: true });
  const pg = await PGlite.create({ dataDir: dir ?? undefined, extensions: { pg_trgm } });
  const bus = new EventEmitter().setMaxListeners(0);
  return {
    kind: "pglite",
    query: async <T,>(sql: string, params?: unknown[]) => (await pg.query<T>(sql, params)).rows,
    exec: async (sql) => void (await pg.exec(sql)),
    tx: (fn) => pg.transaction((t) =>
      fn({ query: async <T,>(sql: string, params?: unknown[]) => (await t.query<T>(sql, params)).rows })) as never,
    publish: async (m) => void bus.emit(CHANNEL, m),
    subscribe: (cb) => { bus.on(CHANNEL, cb); return () => void bus.off(CHANNEL, cb); },
    close: () => pg.close(),
  };
}

async function openPostgres(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  pg.types.setTypeParser(20, Number); // int8: gli id Roblox stanno sotto 2^53
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on("error", (e) => console.error("[db] connessione inattiva persa:", e.message));
  const bus = new EventEmitter().setMaxListeners(0);
  let listening = false;
  let closed = false;

  const listen = async () => {
    const client = new pg.Client({ connectionString: url });
    let retried = false;
    const retry = () => {
      if (retried || closed) return;
      retried = true;
      setTimeout(() => void listen(), 3000).unref();
    };
    client.on("notification", (n) => bus.emit(CHANNEL, n.payload ?? ""));
    client.on("error", retry);
    client.on("end", retry);
    try {
      await client.connect();
      await client.query(`LISTEN ${CHANNEL}`);
      bus.once("close", () => void client.end());
    } catch { retry(); }
  };

  return {
    kind: "postgres",
    query: async <T,>(sql: string, params?: unknown[]) => (await pool.query(sql, params)).rows as T[],
    exec: async (sql) => void (await pool.query(sql)),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query("BEGIN");
        const out = await fn({ query: async <T,>(sql: string, params?: unknown[]) => (await c.query(sql, params)).rows as T[] });
        await c.query("COMMIT");
        return out;
      } catch (e) {
        await c.query("ROLLBACK").catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    publish: async (m) => void (await pool.query("SELECT pg_notify($1, $2)", [CHANNEL, m])),
    subscribe(cb) {
      if (!listening) { listening = true; void listen(); }
      bus.on(CHANNEL, cb);
      return () => void bus.off(CHANNEL, cb);
    },
    async close() { closed = true; bus.emit("close"); await pool.end(); },
  };
}

export async function migrate(db: Db): Promise<string[]> {
  const read = (f: string) => readFileSync(path.join(process.cwd(), "db/migrations", f), "utf8");
  const applied: string[] = [];
  await db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())");
  const has = async (n: string) => (await db.query("SELECT 1 FROM schema_migrations WHERE name=$1", [n])).length > 0;
  const run = async (n: string) => {
    await db.exec(`BEGIN;\n${read(n)}\nINSERT INTO schema_migrations(name) VALUES ('${n}');\nCOMMIT;`);
    applied.push(n);
  };
  if (!(await has("001_core.sql"))) await run("001_core.sql");
  if (!(await has("002_timescale.sql"))) {
    const ok = await db.query("SELECT 1 FROM pg_available_extensions WHERE name='timescaledb'");
    if (ok.length) await run("002_timescale.sql");
  }
  if (!(await has("003_catalog.sql"))) await run("003_catalog.sql");
  if (!(await has("004_items.sql"))) await run("004_items.sql");
  if (!(await has("005_peaks.sql"))) await run("005_peaks.sql");
  if (!(await has("006_earned.sql"))) await run("006_earned.sql");
  if (!(await has("007_past.sql"))) await run("007_past.sql");
  if (!(await has("008_earned_average.sql"))) await run("008_earned_average.sql");
  return applied;
}

export async function openDb(opts: { url?: string; dir?: string | null } = {}): Promise<Db> {
  const db = opts.url ? await openPostgres(opts.url) : await openPglite(opts.dir ?? null);
  await migrate(db);
  return db;
}

// Una sola istanza per processo, anche con l'hot reload di Next.
const g = globalThis as unknown as { __undertickDb?: Promise<Db> };
export function getDb(): Promise<Db> {
  if (!g.__undertickDb) {
    const opened = openDb({
      url: process.env.DATABASE_URL,
      dir: path.join(dataDir(), "db"),
    });
    g.__undertickDb = opened;
    opened.catch(() => { g.__undertickDb = undefined; });
  }
  return g.__undertickDb;
}
