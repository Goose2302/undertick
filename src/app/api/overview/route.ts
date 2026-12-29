import { handler, remember } from "@/server/api";
import { overview } from "@/server/queries";
export const dynamic = "force-dynamic";
const read = remember(10_000, overview);
export const GET = handler(async () => Response.json(await read()));
