/**
 * Adapter per Roblox Open Cloud, solo con chiave API nell'header x-api-key.
 *
 * Perché non OAuth: gli scope OAuth pubblici non includono la lettura delle analytics né l'elenco
 * degli universi di un utente. La chiave con universe.analytics:read è l'unica strada ufficiale.
 */
export interface KeyInfo { name: string; userId: number; enabled: boolean; expired: boolean; expiresAt: string | null; hasAnalytics: boolean; extraScopes: string[]; universeIds: number[] }
export interface MetricQuery {
  metric: string; granularity: "OneHour" | "OneDay" | "OneWeek" | "OneMonth" | "None"; startTime: string; endTime: string;
  breakdown?: string[]; limit?: number;
}
export interface MetricPoint { time: string; value: number | null; status?: string }
export interface MetricSeries { breakdowns: { dimension?: string; value?: string; displayValue?: string }[]; dataPoints: MetricPoint[] }
export interface AnalyticsClient {
  introspect(key: string): Promise<KeyInfo>;
  query(key: string, owner: number, universeId: number, q: MetricQuery): Promise<MetricSeries[]>;
}
export class OpenCloudError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

const BASE = "https://apis.roblox.com";
type Deps = { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; now?: () => number };
type Operation = { done?: boolean; path?: string; response?: { values?: MetricSeries[] }; error?: { code?: number; message?: string } };

/** Riconosce il cookie di sessione: va rifiutato prima ancora di fare qualunque richiesta. */
export const looksLikeCookie = (s: string) => /_\|WARNING|\.ROBLOSECURITY|DO-NOT-SHARE-THIS/i.test(s);

export class OpenCloudClient implements AnalyticsClient {
  private d: Required<Deps>;
  private windows = new Map<number, number[]>();
  constructor(deps: Deps = {}) {
    this.d = { fetch: deps.fetch ?? ((...a) => fetch(...a)), sleep: deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))), now: deps.now ?? Date.now };
  }

  /** Il limite è 30 query al minuto per proprietario della chiave: ne usiamo al massimo 28. */
  private async slot(owner: number) {
    for (;;) {
      const now = this.d.now();
      const w = (this.windows.get(owner) ?? []).filter((t) => t > now - 60_000);
      this.windows.set(owner, w);
      if (w.length < 28) { w.push(now); return; }
      await this.d.sleep(w[0]! + 60_050 - now);
    }
  }

  private async call(url: string, init: RequestInit): Promise<{ status: number; body: Operation & Record<string, unknown> }> {
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await this.d.fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20_000) });
      } catch (e) {
        if (attempt < 2) { await this.d.sleep(800 * 2 ** attempt); continue; }
        throw new OpenCloudError(0, `Roblox cannot be reached: ${(e as Error).message}`);
      }
      const body = (await res.json().catch(() => ({}))) as Operation & Record<string, unknown>;
      if (res.ok) return { status: res.status, body };
      if ((res.status === 429 || res.status >= 500) && attempt < 2) {
        const after = Number(res.headers.get("retry-after"));
        await this.d.sleep(after > 0 ? Math.min(after, 60) * 1000 : 1500 * 2 ** attempt);
        continue;
      }
      const why = body.error?.message ?? (body.errors as { message?: string }[] | undefined)?.[0]?.message ?? (typeof body.message === "string" ? body.message : "");
      const human = res.status === 400 && url.endsWith("/introspect") ? "Roblox does not recognize this key. Copy it again in full from the Creator Hub"
        : res.status === 401 || res.status === 403 ? "Invalid key, or no permission for this game"
        : res.status === 429 ? "Open Cloud request limit reached, try again in a minute" : `Open Cloud error ${res.status}`;
      throw new OpenCloudError(res.status, why ? `${human}: ${why}` : human);
    }
  }

  async introspect(key: string): Promise<KeyInfo> {
    const { body } = await this.call(`${BASE}/api-keys/v1/introspect`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ apiKey: key }),
    });
    const scopes = (Array.isArray(body.scopes) ? body.scopes : []) as { name?: string; operations?: string[]; universeIds?: (string | number)[] }[];
    const isAnalytics = (n = "") => /^universe[.-]analytics/.test(n);
    const canRead = (s: { name?: string; operations?: string[] }) =>
      isAnalytics(s.name) && (/:read$/.test(s.name ?? "") || (s.operations ?? []).some((o) => /read/i.test(o)));
    if (typeof body.authorizedUserId !== "number" && typeof body.authorizedUserId !== "string") throw new OpenCloudError(502, "Unexpected response while checking the key");
    return {
      name: String(body.name ?? "unnamed key"), userId: Number(body.authorizedUserId),
      enabled: body.enabled !== false, expired: body.expired === true, expiresAt: (body.expirationTimeUtc as string | undefined) ?? null,
      hasAnalytics: scopes.some(canRead), extraScopes: scopes.filter((s) => !isAnalytics(s.name)).map((s) => s.name ?? "?"),
      universeIds: scopes.flatMap((s) => s.universeIds ?? []).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0),
    };
  }

  async query(key: string, owner: number, universeId: number, q: MetricQuery): Promise<MetricSeries[]> {
    await this.slot(owner);
    let { body } = await this.call(`${BASE}/analytics-query-api/v1/universes/${universeId}/metrics`, {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": key }, body: JSON.stringify(q),
    });
    for (let i = 0; body.done === false; i++) {
      if (i >= 12) throw new OpenCloudError(504, "Roblox is still working on the query, try again soon");
      // Il path arriva dalla risposta: si accetta solo se resta dentro l'API delle analytics.
      if (!body.path || !/^\/?v1\/universes\/\d+\/operations\/[\w./-]+$/.test(body.path) || body.path.includes("..")) throw new OpenCloudError(502, "Unexpected operation path");
      await this.d.sleep(Math.min(500 * 1.6 ** i, 5000));
      ({ body } = await this.call(`${BASE}/analytics-query-api/${body.path.replace(/^\//, "")}`, { method: "GET", headers: { "x-api-key": key } }));
    }
    if (body.error) throw new OpenCloudError(502, body.error.message ?? "Query rejected");
    return body.response?.values ?? [];
  }
}
