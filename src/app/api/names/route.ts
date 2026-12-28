import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { nameWords } from "@/server/names";
export const dynamic = "force-dynamic";
export const GET = handler(async () => Response.json(await nameWords(await getDb())));
