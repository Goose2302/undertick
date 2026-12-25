import type { Db } from "./db.ts";
import type { CatalogSource } from "./sources/types.ts";
import { Steady, type Stretch } from "../lib/steady.ts";
import type { LiveMessage } from "../lib/types.ts";

/** Una lettura ogni 5 secondi per i giochi aperti in una pagina, una al minuto per i 50 più giocati. */
export const EVERY = 5000;
const OPEN = 20_000, REST = 60_000, TOP = 50, KEEP = 65 * 60_000;
type Count = { id: number; playing: number; visits: number };

/**
 * Letture ravvicinate per i grafici live. I 50 giochi più giocati restano solo in memoria, così il loro grafico
 * è già pieno quando si apre la pagina. Nel database finiscono i cambi dei soli giochi aperti.
 */
export class LiveHub {
  private lines = new Map<number, Steady>();
  private open = new Map<number, number>();
  private seeded = new Map<number, Promise<void>>();
  private topAt = 0;
  private wake = () => {};
  private waiting: (() => void)[] = [];
  private stopped = false;
  private running = false;
  constructor(private db: Db, private source: Pick<CatalogSource, "players">) {}

  start() { if (!this.running) { this.running = true; void this.loop(); } return this; }
  stop() { this.stopped = true; this.wake(); }

  /** Segna il gioco come aperto e restituisce la sua linea. La prima volta aspetta una lettura fresca, al massimo 4 secondi. */
  async watch(id: number): Promise<{ line: Stretch[]; readAt: number | null }> {
    const fresh = (this.open.get(id) ?? 0) > Date.now();
    this.open.set(id, Date.now() + OPEN);
    if (!this.seeded.has(id)) this.seeded.set(id, this.seed(id).catch(() => { this.seeded.delete(id); }));
    await this.seeded.get(id);
    if (!fresh) {
      const read = new Promise<void>((ok) => this.waiting.push(ok));
      this.wake();
      await Promise.race([read, new Promise((r) => setTimeout(r, 4000))]);
    }
    const s = this.lines.get(id);
    return { line: s?.list ?? [], readAt: s?.readAt || null };
  }

  /** Quello che il database sa già degli ultimi minuti finisce prima delle letture in memoria. */
  private async seed(id: number) {
    const rows = await this.db.query<{ t: number; playing: number }>(
      `SELECT extract(epoch FROM ts)::float8 * 1000 AS t, playing FROM samples WHERE universe_id=$1 AND ts > now() - make_interval(secs => $2::float8) ORDER BY ts`, [id, KEEP / 1000]);
    const old = this.lines.get(id), s = new Steady(KEEP), first = old?.list[0]?.[0] ?? Infinity;
    for (const r of rows) if (Number(r.t) < first) s.push(Number(r.t), Number(r.playing));
    for (const [from, to, playing] of old?.list ?? []) { s.push(from, playing); if (to > from) s.push(to, playing); }
    this.lines.set(id, s);
  }

  /** Un giro di letture. Separato dal ciclo per poterlo provare. */
  async step(at?: Date): Promise<void> {
    const now = at?.getTime() ?? Date.now();
    for (const [id, until] of this.open) if (until <= now) { this.open.delete(id); this.seeded.delete(id); }
    const open = [...this.open.keys()], ids = new Set(open);
    if (now - this.topAt >= REST) {
      this.topAt = now;
      for (const r of await this.db.query<{ universe_id: number }>("SELECT universe_id FROM universe_stats WHERE playing > 0 ORDER BY playing DESC LIMIT $1", [TOP])) ids.add(Number(r.universe_id));
      for (const [id, s] of this.lines) if (!ids.has(id) && now - s.readAt > KEEP) this.lines.delete(id);
    }
    const all = [...ids], waiting = this.waiting.splice(0);
    try {
      for (let i = 0; i < all.length; i += 50) {
        const got = await this.source.players(all.slice(i, i + 50)), t = at ?? new Date();
        const changed = got.filter((g) => {
          let s = this.lines.get(g.id);
          if (!s) this.lines.set(g.id, s = new Steady(KEEP));
          return s.push(t.getTime(), g.playing) && this.open.has(g.id);
        });
        if (changed.length) await this.save(changed, t);
      }
    } finally { for (const ok of waiting) ok(); }
  }

  private async save(rows: Count[], at: Date) {
    const json = JSON.stringify(rows), ts = at.toISOString();
    await this.db.tx(async (q) => {
      await q.query(
        `INSERT INTO samples (universe_id, ts, playing, visits) SELECT id, $2::timestamptz, playing, visits
         FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, playing int, visits bigint) ON CONFLICT DO NOTHING`, [json, ts]);
      // Solo per i giochi già letti almeno una volta: la prima lettura completa spetta alla raccolta.
      await q.query(
        `UPDATE universe_stats s SET playing=r.playing, visits=r.visits, last_sync_at=$2::timestamptz, peak_all=GREATEST(COALESCE(s.peak_all,0), r.playing),
           peak_at=CASE WHEN r.playing > COALESCE(s.peak_all,0) THEN $2::timestamptz ELSE s.peak_at END
         FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, playing int, visits bigint) WHERE s.universe_id=r.id AND s.first_sample_at IS NOT NULL`, [json, ts]);
    });
    await this.db.publish(JSON.stringify({ type: "ticks", at: at.getTime(), rows: rows.map((r) => [r.id, r.playing]) } satisfies LiveMessage));
  }

  private async loop() {
    let fails = 0;
    while (!this.stopped) {
      const t0 = Date.now();
      try { await this.step(); fails = 0; }
      catch (e) { if (fails++ === 0) console.error("[live]", (e as Error).message, (e as { body?: string }).body ?? ""); }
      // Dopo un 429 l'attesa chiesta da Roblox la impone già il client HTTP: qui si rallenta solo se gli errori continuano.
      const pause = Math.max(this.waiting.length ? 0 : 250, Math.min(EVERY * 2 ** Math.max(0, Math.min(fails - 1, 4)), 60_000) - (Date.now() - t0));
      await new Promise<void>((ok) => { const t = setTimeout(ok, pause); this.wake = () => { clearTimeout(t); ok(); }; if (this.waiting.length && !fails) this.wake(); });
    }
  }
}

const g = globalThis as unknown as { __undertickLive?: LiveHub };
export const getLive = (db: Db, source: CatalogSource): LiveHub => (g.__undertickLive ??= new LiveHub(db, source).start());
