import type { AnalyticsClient } from "./client.ts";
import { validPoints } from "./metrics.ts";

/** Robux spesi davvero in un gioco proprio, dalla metrica che Roblox chiama "Robux Spent (Realtime)". */
export interface OfficialSales {
  hours: { t: string; v: number }[];
  products: { key: string; name: string; robux: number }[];
  note: string | null; fetchedAt: string;
}
const METRIC = "ItemMonetizationRevenue";

export async function officialSales(client: AnalyticsClient, key: string, owner: number, universeId: number, now = new Date()): Promise<OfficialSales> {
  const back = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString(), endTime = now.toISOString();
  const [hours, products] = await Promise.allSettled([
    client.query(key, owner, universeId, { metric: METRIC, granularity: "OneHour", startTime: back(48), endTime }),
    client.query(key, owner, universeId, { metric: METRIC, granularity: "None", breakdown: ["ProductKey"], limit: 50, startTime: back(24), endTime }),
  ]);
  if (hours.status === "rejected") throw hours.reason;
  return {
    hours: validPoints(hours.value[0]),
    products: products.status === "rejected" ? [] : products.value.flatMap((s) => {
      const b = s.breakdowns[0], robux = validPoints(s).reduce((a, p) => a + p.v, 0);
      return robux > 0 ? [{ key: b?.value ?? "", name: b?.displayValue ?? "", robux }] : [];
    }).sort((a, b) => b.robux - a.robux),
    note: products.status === "rejected" ? (products.reason as Error).message : null, fetchedAt: now.toISOString(),
  };
}
