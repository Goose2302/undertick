import type { Timeframe } from "./types.ts";
export const DAY_S = 86_400;
type Table = "samples" | "ccu_1h" | "ccu_1d";
type Spec = { days: number | null; table: Table; bucketSec: number; spark: { table: Table; sec: number; n: number } };
/** Ogni timeframe legge la risoluzione più grossa che basta: mai campioni grezzi oltre le 24 ore. */
export const TF: Record<Timeframe, Spec> = {
  "24h": { days: 1, table: "samples", bucketSec: 600, spark: { table: "samples", sec: 900, n: 96 } },
  "7d": { days: 7, table: "ccu_1h", bucketSec: 3600, spark: { table: "ccu_1h", sec: 4 * 3600, n: 42 } },
  "30d": { days: 30, table: "ccu_1h", bucketSec: 4 * 3600, spark: { table: "ccu_1d", sec: DAY_S, n: 30 } },
  "6m": { days: 182, table: "ccu_1d", bucketSec: DAY_S, spark: { table: "ccu_1d", sec: 7 * DAY_S, n: 26 } },
  "12m": { days: 365, table: "ccu_1d", bucketSec: DAY_S, spark: { table: "ccu_1d", sec: 14 * DAY_S, n: 26 } },
  ALL: { days: null, table: "ccu_1d", bucketSec: DAY_S, spark: { table: "ccu_1d", sec: 30 * DAY_S, n: 36 } },
};
