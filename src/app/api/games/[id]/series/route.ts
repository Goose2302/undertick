import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { series } from "@/server/queries";
import { TIMEFRAMES } from "@/lib/types";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id);
  const tf = z.enum(TIMEFRAMES).parse(new URL(req.url).searchParams.get("tf") ?? "24h");
  const s = await series(await getDb(), id, tf);
  return s ? Response.json(s) : Response.json({ error: "Game not found" }, { status: 404 });
});
