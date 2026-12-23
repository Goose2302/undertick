import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { chart, chartLists } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => {
  const db = await getDb();
  const id = z.string().max(80).nullable().parse(new URL(req.url).searchParams.get("id"));
  if (!id) return Response.json({ lists: await chartLists(db) });
  const c = await chart(db, id);
  return c ? Response.json(c) : Response.json({ error: "Chart not found" }, { status: 404 });
});
