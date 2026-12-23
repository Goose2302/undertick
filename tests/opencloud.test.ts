import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { looksLikeCookie, OpenCloudClient, type AnalyticsClient, type MetricQuery } from "@/server/opencloud/client";
import { officialReport } from "@/server/opencloud/metrics";
import { officialSales } from "@/server/opencloud/sales";
import { seal, unseal } from "@/server/opencloud/links";

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const noSleep = async () => {};
const Q: MetricQuery = { metric: "DailyActiveUsers", granularity: "OneDay", startTime: "2026-12-01T00:00:00Z", endTime: "2026-12-08T00:00:00Z" };

describe("Open Cloud", () => {
  it("manda la chiave solo nell'header e segue le operazioni lunghe", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const c = new OpenCloudClient({ sleep: noSleep, fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return calls.length === 1 ? json({ path: "v1/universes/7/operations/metrics/op1", done: false }, 202)
        : json({ done: true, response: { values: [{ breakdowns: [], dataPoints: [{ time: "2026-12-01T00:00:00Z", value: 4 }] }] } });
    }) as unknown as typeof fetch });
    const r = await c.query("K", 1, 7, Q);
    expect(r[0]!.dataPoints[0]!.value).toBe(4);
    expect(calls.map((x) => x.url)).toEqual(["https://apis.roblox.com/analytics-query-api/v1/universes/7/metrics", "https://apis.roblox.com/analytics-query-api/v1/universes/7/operations/metrics/op1"]);
    expect(calls.every((x) => (x.init.headers as Record<string, string>)["x-api-key"] === "K" && !x.url.includes("K"))).toBe(true);
  });
  it("rifiuta un path di polling che esce dall'API", async () => {
    const c = new OpenCloudClient({ sleep: noSleep, fetch: (async () => json({ path: "../../evil", done: false }, 202)) as unknown as typeof fetch });
    await expect(c.query("K", 1, 7, Q)).rejects.toThrow("Unexpected");
  });
  it("resta sotto 30 query al minuto", async () => {
    let t = 0; const at: number[] = [];
    const c = new OpenCloudClient({ now: () => t, sleep: async (ms) => { t += ms; }, fetch: (async () => { at.push(t); return json({ done: true, response: { values: [] } }); }) as unknown as typeof fetch });
    for (let i = 0; i < 60; i++) await c.query("K", 1, 7, Q);
    for (const s of at) expect(at.filter((x) => x >= s && x < s + 60_000).length).toBeLessThanOrEqual(30);
  });
  it("legge permessi e scope in eccesso", async () => {
    const c = new OpenCloudClient({ fetch: (async () => json({ name: "k", authorizedUserId: 5, enabled: true, expired: false, scopes: [{ name: "universe-analytics", operations: ["universe.analytics:read"] }, { name: "universe-datastores", operations: ["write"] }] })) as unknown as typeof fetch });
    expect(await c.introspect("K")).toMatchObject({ userId: 5, hasAnalytics: true, extraScopes: ["universe-datastores"] });
  });
  it("riconosce il cookie di sessione", () => {
    expect(looksLikeCookie("_|WARNING:-DO-NOT-SHARE-THIS.--abc")).toBe(true);
    expect(looksLikeCookie("abc123")).toBe(false);
  });
});
describe("report ufficiale", () => {
  const client = (d1: number, fail?: string): AnalyticsClient => ({
    introspect: async () => { throw new Error(); },
    query: async (_k, _o, _u, q) => {
      if (q.metric === fail) throw new Error("negato");
      const v = q.metric === "ForwardD1Retention" ? d1 : q.metric === "PayingUsersCVR" ? d1 / 5 : 10;
      return [{ breakdowns: [{ value: "Phone" }], dataPoints: [{ time: "2026-12-01", value: v }, { time: "2026-12-02", value: 999, status: "Projected" }] }];
    },
  });
  it("normalizza frazioni e percentuali allo stesso risultato ed esclude le proiezioni", async () => {
    const a = await officialReport(client(0.1), "K", 1, 1), b = await officialReport(client(10), "K", 1, 1);
    expect(a.metrics.d1.value).toBeCloseTo(10); expect(b.metrics.d1.value).toBeCloseTo(10);
    expect(a.metrics.payers.value).toBeCloseTo(2); expect(a.revenue7).toBe(10);
  });
  it("una metrica negata non blocca le altre", async () => {
    const r = await officialReport(client(0.1, "DailyRevenue"), "K", 1, 1);
    expect(r.metrics.revenue).toMatchObject({ value: null, note: "negato" }); expect(r.metrics.dau.value).toBe(10);
  });
  it("senza D1 dichiara l'unità non confermata", async () => {
    expect((await officialReport(client(0.1, "ForwardD1Retention"), "K", 1, 1)).metrics.payers.unit).toBe("raw");
  });
});
it("cifra la chiave e rileva manomissioni", () => {
  const k = randomBytes(32), s = seal("segreto", k);
  expect(s).not.toContain("segreto"); expect(unseal(s, k)).toBe("segreto");
  const bad = Buffer.from(s, "base64"); bad[bad.length - 1]! ^= 1;
  expect(() => unseal(bad.toString("base64"), k)).toThrow();
});

describe("vendite vere", () => {
  const client = (deny: "" | "ore" | "oggetti"): AnalyticsClient => ({
    introspect: async () => { throw new Error("non usato"); },
    query: async (_k, _o, _u, q) => {
      expect(q.metric).toBe("ItemMonetizationRevenue");
      if (deny === (q.breakdown ? "oggetti" : "ore")) throw new Error("negato");
      return q.breakdown ? [{ breakdowns: [{ value: "p-1", displayValue: "VIP" }], dataPoints: [{ time: "x", value: 5 }] }, { breakdowns: [{ value: "p-2" }], dataPoints: [{ time: "x", value: 50 }] }]
        : [{ breakdowns: [], dataPoints: [{ time: "2026-12-23T10:00:00Z", value: 55 }, { time: "2026-12-23T11:00:00Z", value: null }] }];
    },
  });
  it("legge le ore e ordina gli oggetti", async () => {
    const r = await officialSales(client(""), "K", 1, 1);
    expect(r.hours).toEqual([{ t: "2026-12-23T10:00:00Z", v: 55 }]); expect(r.products.map((p) => [p.key, p.name, p.robux])).toEqual([["p-2", "", 50], ["p-1", "VIP", 5]]);
  });
  it("senza la divisione per oggetto le ore restano", async () => {
    expect(await officialSales(client("oggetti"), "K", 1, 1)).toMatchObject({ products: [], note: "negato" });
    await expect(officialSales(client("ore"), "K", 1, 1)).rejects.toThrow("negato");
  });
});
