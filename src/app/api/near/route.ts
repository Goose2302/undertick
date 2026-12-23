import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { nearRevenue } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json({ rows: await nearRevenue(await getDb(), z.coerce.number().min(0.01).max(1e9).parse(new URL(req.url).searchParams.get("usd"))) }));
