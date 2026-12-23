import { z } from "zod";
import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { genreStats } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => Response.json({ rows: await genreStats(await getDb(), z.enum(["genre", "sub"]).parse(new URL(req.url).searchParams.get("by") ?? "genre")) }));
