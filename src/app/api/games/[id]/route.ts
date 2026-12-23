import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { gameDetail } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id);
  const d = await gameDetail(await getDb(), id, "24h");
  return d ? Response.json(d) : Response.json({ error: "Game not found" }, { status: 404 });
});
