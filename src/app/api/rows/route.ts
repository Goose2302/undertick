import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { gamesByIds, idList } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json({ rows: await gamesByIds(await getDb(), idList.parse(new URL(req.url).searchParams.get("ids")), "24h") }));
