import { handler, remember } from "@/server/api";
import { launches } from "@/server/queries";
export const dynamic = "force-dynamic";
const read = remember(60_000, launches);
export const GET = handler(async () => Response.json(await read()));
