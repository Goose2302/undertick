import { handler, remember } from "@/server/api";
import { home } from "@/server/queries";
export const dynamic = "force-dynamic";
const read = remember(10_000, home);
export const GET = handler(async () => Response.json(await read()));
