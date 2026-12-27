import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { askCreator } from "@/server/ingest/ingest";
import { creatorProfile, profileKeys } from "@/server/queries";
export const dynamic = "force-dynamic";
/** Uno o due creator, nell'ordine chiesto: chi non è in catalogo torna null. */
export const GET = handler(async (req: Request) => {
  const keys = profileKeys.parse(new URL(req.url).searchParams.get("keys") ?? ""), db = await getDb();
  await Promise.all(keys.map((k) => askCreator(db, k.type, k.id)));
  return Response.json({ creators: await Promise.all(keys.map((k) => creatorProfile(db, k))) });
});
