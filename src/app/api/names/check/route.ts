import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { nameCheck, nameParams } from "@/server/names";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json(await nameCheck(await getDb(), nameParams.parse(Object.fromEntries(new URL(req.url).searchParams)))));
