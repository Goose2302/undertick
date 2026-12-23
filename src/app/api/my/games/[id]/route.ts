import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { reportFor, SESSION_COOKIE } from "@/server/opencloud/links";
import { PUBLIC_BENCHMARK } from "@/server/opencloud/metrics";
import { peerBenchmark } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id);
  const official = await reportFor((await cookies()).get(SESSION_COOKIE)?.value, id);
  return Response.json({ official, peers: await peerBenchmark(await getDb(), id), benchmark: PUBLIC_BENCHMARK });
});
