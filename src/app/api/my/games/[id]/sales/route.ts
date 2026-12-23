import { cookies } from "next/headers";
import { z } from "zod";
import { handler } from "@/server/api";
import { salesFor, SESSION_COOKIE } from "@/server/opencloud/links";
export const dynamic = "force-dynamic";
export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = z.coerce.number().int().positive().safe().parse((await ctx.params).id);
  return Response.json(await salesFor((await cookies()).get(SESSION_COOKIE)?.value, id));
});
