import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import type { Db } from "../db.ts";

/** Letture di prima di Undertick, raccolte da fonti che lo permettono (data/README.md). */
export const pastFile = () => path.join(process.cwd(), "data", "past.ndjson.gz");
const count = z.number().int().nonnegative();
export const pastHead = z.object({ v: z.literal(1), sources: z.record(z.string(), z.tuple([z.string(), z.url({ protocol: /^https$/ })])) });
export const pastGame = z.object({ id: count.positive(), r: z.array(z.tuple([count, count.nullable(), count.nullable(), z.string()])).min(1) });

/** Allinea la tabella al file. Se il file non è cambiato dall'ultima volta non tocca niente. */
export async function importPast(db: Db, file = pastFile()): Promise<number> {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return 0;
  const raw = readFileSync(/*turbopackIgnore: true*/ file), sha = createHash("sha256").update(raw).digest("hex");
  const last = (await db.query<{ value: { sha: string } }>("SELECT value FROM worker_state WHERE key='past'"))[0]?.value;
  if (last?.sha === sha) return 0;
  const [head, ...games] = gunzipSync(raw).toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as unknown);
  const { sources } = pastHead.parse(head);
  const rows = games.flatMap((x) => {
    const g = pastGame.parse(x);
    return g.r.map(([t, p, v, s]) => {
      if (!sources[s]) throw new Error(`data/past.ndjson.gz: fonte sconosciuta "${s}"`);
      return { id: g.id, t, p, v, s };
    });
  });
  await db.tx(async (q) => {
    await q.query("DELETE FROM past_readings");
    for (let i = 0; i < rows.length; i += 5000)
      await q.query(`INSERT INTO past_readings (universe_id, ts, playing, visits, source, url)
        SELECT id, to_timestamp(t), p, v, $2::jsonb->s->>0, $2::jsonb->s->>1 FROM jsonb_to_recordset($1::jsonb) AS r(id bigint, t float8, p int, v bigint, s text) ON CONFLICT DO NOTHING`,
        [JSON.stringify(rows.slice(i, i + 5000)), JSON.stringify(sources)]);
    await q.query("INSERT INTO worker_state (key, value, at) VALUES ('past', $1::jsonb, now()) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, at=now()", [JSON.stringify({ sha, rows: rows.length })]);
  });
  return rows.length;
}
