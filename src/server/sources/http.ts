/** Client HTTP con distanza minima per endpoint, retry con backoff e rispetto di Retry-After. */
export class HttpError extends Error {
  constructor(public status: number, public url: string, public body: string) { super(`HTTP ${status} from ${new URL(url).host}`); }
}
type Lane = { base: number; spacing: number; nextAt: number };
export interface HttpOptions { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number; retries?: number; timeoutMs?: number }

export class RobloxHttp {
  private lanes = new Map<string, Lane>();
  private o: Required<HttpOptions>;
  constructor(opts: HttpOptions = {}) {
    this.o = {
      fetch: opts.fetch ?? ((...a) => fetch(...a)),
      sleep: opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      now: opts.now ?? Date.now, retries: opts.retries ?? 3, timeoutMs: opts.timeoutMs ?? 10_000,
    };
  }

  /** Riserva il prossimo slot della corsia: chiamate concorrenti si mettono in fila. */
  private async take(name: string, base: number) {
    const lane = this.lanes.get(name) ?? { base, spacing: base, nextAt: 0 };
    this.lanes.set(name, lane);
    const at = Math.max(this.o.now(), lane.nextAt);
    lane.nextAt = at + lane.spacing;
    const wait = at - this.o.now();
    if (wait > 0) await this.o.sleep(wait);
    return lane;
  }

  async json<T>(url: string, lane: { name: string; spacing: number }, init?: RequestInit, retries = this.o.retries): Promise<{ status: number; data: T }> {
    let last: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      const l = await this.take(lane.name, lane.spacing);
      let backoff = 1000 * 2 ** attempt * (0.75 + Math.random() * 0.5);
      try {
        const res = await this.o.fetch(url, {
          ...init, signal: AbortSignal.timeout(this.o.timeoutMs),
          headers: { accept: "application/json", "user-agent": "undertick/0.4", ...init?.headers },
        });
        if (res.ok) {
          l.spacing = Math.max(l.base, l.spacing * 0.95); // rientro graduale dopo un 429
          return { status: res.status, data: (await res.json()) as T };
        }
        const err = new HttpError(res.status, url, (await res.text()).slice(0, 500));
        if (res.status !== 429 && res.status < 500) throw err;
        last = err;
        const hint = Number(res.headers.get("retry-after") ?? res.headers.get("x-ratelimit-reset"));
        if (Number.isFinite(hint) && hint > 0) backoff = Math.min(hint * 1000, 120_000);
        if (res.status === 429) {
          l.spacing = Math.min(l.spacing * 1.5, 30_000);
          l.nextAt = Math.max(l.nextAt, this.o.now() + backoff);
        }
      } catch (e) {
        if (e instanceof HttpError && e.status !== 429 && e.status < 500) throw e;
        last = e;
      }
      if (attempt < retries) await this.o.sleep(backoff);
    }
    throw last;
  }
}
