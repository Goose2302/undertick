import type { AnalyticsClient, MetricPoint, MetricSeries } from "./client.ts";

export interface OfficialMetric { label: string; unit: "robux" | "users" | "minutes" | "percent" | "raw"; value: number | null; series: { t: string; v: number }[]; note: string | null }
export interface OfficialReport {
  metrics: Record<"revenue" | "dau" | "session" | "d1" | "d7" | "d30" | "payers" | "arpdau", OfficialMetric>;
  platforms: { name: string; share: number }[]; revenue7: number | null; fetchedAt: string;
}
const SPEC = {
  revenue: ["DailyRevenue", "Daily income", "robux"], dau: ["DailyActiveUsers", "Daily active users", "users"],
  session: ["AverageSessionLengthMinutes", "Session length", "minutes"], d1: ["ForwardD1Retention", "Day 1 retention", "percent"],
  d7: ["ForwardD7Retention", "Day 7 retention", "percent"], d30: ["ForwardD30Retention", "Day 30 retention", "percent"],
  payers: ["PayingUsersCVR", "Paying users", "percent"], arpdau: ["AverageRevenuePerUser", "Income per active user", "robux"],
} as const;
type Key = keyof typeof SPEC;

/** Scarta i punti previsionali e quelli senza valore. I giorni assenti restano assenti, non diventano zero. */
export const validPoints = (s: MetricSeries | undefined): { t: string; v: number }[] =>
  (s?.dataPoints ?? []).filter((p: MetricPoint) => typeof p.value === "number" && p.status !== "Projected").map((p) => ({ t: p.time, v: p.value as number }))
    .sort((a, b) => a.t.localeCompare(b.t));
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export async function officialReport(client: AnalyticsClient, key: string, owner: number, universeId: number, now = new Date()): Promise<OfficialReport> {
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())); // fino a ieri compreso
  const range = (days: number) => ({ startTime: new Date(end.getTime() - days * 86_400_000).toISOString(), endTime: end.toISOString() });
  const keys = Object.keys(SPEC) as Key[];
  const jobs = await Promise.allSettled([
    ...keys.map((k) => client.query(key, owner, universeId, { metric: SPEC[k][0], granularity: "OneDay", ...range(k === "d30" ? 60 : k === "d7" ? 37 : 30) })),
    client.query(key, owner, universeId, { metric: "DailyActiveUsers", granularity: "None", breakdown: ["Platform"], limit: 6, ...range(28) }),
  ]);
  // Se tutto fallisce è un problema di chiave o di rete, non di singole metriche.
  if (jobs.every((j) => j.status === "rejected")) throw (jobs[0] as PromiseRejectedResult).reason;

  const metrics = {} as OfficialReport["metrics"];
  keys.forEach((k, i) => {
    const j = jobs[i]!;
    const pts = j.status === "fulfilled" ? validPoints(j.value[0]) : [];
    metrics[k] = {
      label: SPEC[k][1], unit: SPEC[k][2], series: pts, value: mean(pts.slice(-7).map((p) => p.v)),
      note: j.status === "rejected" ? (j.reason as Error).message : pts.length ? null : "No data in this period",
    };
  });
  // La documentazione non dichiara se le percentuali sono 0–1 o 0–100. Si deduce dal ritorno a 1 giorno,
  // che in un gioco reale non resta sotto l'1% per un mese intero. Senza quel dato si mostra il valore grezzo.
  const d1 = metrics.d1.series.map((p) => p.v).filter((v) => v > 0);
  for (const k of ["d1", "d7", "d30", "payers"] as const) {
    const m = metrics[k];
    if (!m.series.length) continue;
    if (!d1.length) { m.unit = "raw"; m.note = "Unit not confirmed by Roblox: raw value"; continue; }
    if (Math.max(...d1) <= 1) { m.value = m.value === null ? null : m.value * 100; m.series = m.series.map((p) => ({ ...p, v: p.v * 100 })); }
  }
  const pj = jobs.at(-1)!;
  const plat = pj.status === "fulfilled" ? pj.value.map((s) => ({ name: s.breakdowns[0]?.value ?? "Other", v: validPoints(s).reduce((a, p) => a + p.v, 0) })) : [];
  const tot = plat.reduce((a, p) => a + p.v, 0);
  return {
    metrics, platforms: tot ? plat.map((p) => ({ name: p.name, share: (p.v / tot) * 100 })).sort((a, b) => b.share - a.share) : [],
    revenue7: metrics.revenue.value, fetchedAt: now.toISOString(),
  };
}

/** Benchmark pubblici GameAnalytics, giochi con oltre 1 milione di utenti al mese, ago 2025 – lug 2026. */
export const PUBLIC_BENCHMARK = {
  source: "https://gamedevreports.substack.com/p/gameanalytics-key-roblox-and-roblox",
  d1: { median: 10.3, top: 22.2 }, d7: { median: 1.6, top: 9.1 }, d30: { median: 0.5, top: 4.7 }, session: { median: 9.8, top: 21.1 },
};
