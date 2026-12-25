import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { passCheck } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id), d = await passCheck(await getDb(), id);
  return d ? Response.json(d) : Response.json({ error: "Game not found" }, { status: 404 });
});
