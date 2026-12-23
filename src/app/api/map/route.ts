import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { mapGames, mapParams } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json({ games: await mapGames(await getDb(), mapParams.parse(Object.fromEntries(new URL(req.url).searchParams))) }));
