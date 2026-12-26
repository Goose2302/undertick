import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { launches } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async () => Response.json(await launches(await getDb())));
