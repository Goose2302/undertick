import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { chart, chartLists } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => {
  const db = await getDb();
  const q = new URL(req.url).searchParams, id = z.string().max(80).nullable().parse(q.get("id"));
  if (!id) return Response.json({ lists: await chartLists(db) });
  const c = await chart(db, id, z.coerce.number().int().min(1).max(1000).parse(q.get("limit") ?? 1000));
  return c ? Response.json(c) : Response.json({ error: "Chart not found" }, { status: 404 });
});
