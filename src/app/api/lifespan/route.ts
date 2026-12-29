import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { lifespan } from "@/server/lifespan";
export const dynamic = "force-dynamic";
export const GET = handler(async () => Response.json(await lifespan(await getDb())));
