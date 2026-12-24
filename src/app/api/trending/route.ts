import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { trending, trendingParams } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json(await trending(await getDb(), trendingParams.parse(Object.fromEntries(new URL(req.url).searchParams)))));
