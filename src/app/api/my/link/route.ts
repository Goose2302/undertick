import { cookies } from "next/headers";
import { z } from "zod";
import { assertSameOrigin, handler } from "@/server/api";
import { createLink, removeLink, SESSION_COOKIE, SESSION_DAYS } from "@/server/opencloud/links";
export const dynamic = "force-dynamic";
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const { apiKey } = z.object({ apiKey: z.string().min(4).max(5000) }).parse(await req.json());
  const jar = await cookies();
  const r = await createLink(apiKey);
  await removeLink(jar.get(SESSION_COOKIE)?.value);
  jar.set(SESSION_COOKIE, r.session, { httpOnly: true, sameSite: "strict", secure: new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https", path: "/", maxAge: SESSION_DAYS * 86_400 });
  return Response.json({ games: r.games, extraScopes: r.extraScopes });
});
export const DELETE = handler(async (req: Request) => {
  assertSameOrigin(req);
  const jar = await cookies();
  await removeLink(jar.get(SESSION_COOKIE)?.value);
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
});
