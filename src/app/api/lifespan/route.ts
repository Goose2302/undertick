import { handler, remember } from "@/server/api";
import { lifespan } from "@/server/lifespan";
export const dynamic = "force-dynamic";
const read = remember(60_000, lifespan);
export const GET = handler(async () => Response.json(await read()));
