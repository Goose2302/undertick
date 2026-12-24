import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { passParams, passPrices } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json(await passPrices(await getDb(), passParams.parse(Object.fromEntries(new URL(req.url).searchParams)))));
