import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { creators, creatorParams } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json(await creators(await getDb(), creatorParams.parse(Object.fromEntries(new URL(req.url).searchParams)))));
