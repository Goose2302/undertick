import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { getLive } from "@/server/live";
import { getSource } from "@/server/sources";
import type { LiveLine } from "@/lib/types";
export const dynamic = "force-dynamic";

/** Ultimi minuti di un gioco. Finché la pagina continua a chiedere, il gioco si legge ogni 5 secondi. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id), db = await getDb();
  if (!(await db.query("SELECT 1 FROM universes WHERE universe_id=$1", [id])).length) return Response.json({ error: "Game not found" }, { status: 404 });
  const { line, readAt } = await getLive(db, getSource()).watch(id);
  return Response.json({ now: Date.now(), readAt, line } satisfies LiveLine);
});
