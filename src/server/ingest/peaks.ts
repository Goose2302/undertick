import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Db } from "../db.ts";
import { enqueueUniverses } from "./ingest.ts";

/** Picchi pubblicati da altri prima che Undertick leggesse quei giochi (data/README.md). Ogni cifra ha la sua fonte. */
export const peaksFile = () => path.join(process.cwd(), "data", "peaks.json");
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/);
export const peaksSchema = z.object({
  v: z.literal(1),
  sources: z.record(z.string(), z.tuple([z.string(), z.url({ protocol: /^https$/ })])),
  peaks: z.array(z.object({ id: z.number().int().positive(), n: z.string(), p: z.number().int().positive(), from: day, to: day.optional(), min: z.boolean().optional(), s: z.string(), u: z.url({ protocol: /^https$/ }).optional() })),
});

/** Allinea la tabella al file, a ogni avvio. I giochi che mancano nel catalogo ci entrano. */
export async function importPeaks(db: Db, file = peaksFile()): Promise<number> {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return 0;
  const { sources, peaks } = peaksSchema.parse(JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")));
  const rows = peaks.map((k) => {
    const source = sources[k.s];
    if (!source) throw new Error(`data/peaks.json: fonte sconosciuta "${k.s}"`);
    return { id: k.id, p: k.p, m: k.min ?? false, a: k.from, b: k.to ?? k.from, s: source[0], u: k.u ?? source[1] };
  });
  await db.tx(async (q) => {
    await enqueueUniverses(q, rows.map((r) => r.id), "manual");
    await q.query("DELETE FROM known_peaks");
    await q.query(`INSERT INTO known_peaks (universe_id, players, at_least, since, until, source, url)
      SELECT id, p, m, a, b, s, u FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, p int, m boolean, a date, b date, s text, u text)`, [JSON.stringify(rows)]);
  });
  return rows.length;
}
