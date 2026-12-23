import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { home } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async () => Response.json(await home(await getDb())));
