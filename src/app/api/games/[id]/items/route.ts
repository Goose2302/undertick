import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { readItems } from "@/server/ingest/items";
import { gameItems } from "@/server/queries";
import { getSource } from "@/server/sources";
export const dynamic = "force-dynamic";
const FRESH = 10 * 60_000;

/** Listino di un gioco. Se l'ultima lettura ha più di 10 minuti lo rilegge da Roblox prima di rispondere. */
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id), db = await getDb();
  if (!(await db.query("SELECT 1 FROM universes WHERE universe_id=$1", [id])).length) return Response.json({ error: "Game not found" }, { status: 404 });
  await db.query("INSERT INTO item_reads (universe_id, viewed_at) VALUES ($1, now()) ON CONFLICT (universe_id) DO UPDATE SET viewed_at=now()", [id]);
  const old = (await db.query<{ at: string | null }>("SELECT at FROM item_reads WHERE universe_id=$1", [id]))[0]?.at;
  let failed = false;
  if (!old || Date.now() - new Date(old).getTime() > FRESH) {
    try { await readItems(db, getSource(), id); }
    catch (e) { console.error("[items]", (e as Error).message); failed = true; }
  }
  return Response.json({ ...(await gameItems(db, id)), failed });
});
