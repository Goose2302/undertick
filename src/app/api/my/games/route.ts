import { cookies } from "next/headers";
import { z } from "zod";
import { getDb } from "@/server/db";
import { assertSameOrigin, handler } from "@/server/api";
import { addLinkedGame, linkedGames, SESSION_COOKIE } from "@/server/opencloud/links";
import { gamesByIds } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async () => {
  const s = await linkedGames((await cookies()).get(SESSION_COOKIE)?.value);
  if (!s) return Response.json({ link: null, games: [] });
  return Response.json({ link: s.link, games: await gamesByIds(await getDb(), s.ids, "30d") });
});
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const { universeId } = z.object({ universeId: z.coerce.number().int().positive().safe() }).parse(await req.json());
  await addLinkedGame((await cookies()).get(SESSION_COOKIE)?.value, universeId);
  return Response.json({ ok: true });
});
