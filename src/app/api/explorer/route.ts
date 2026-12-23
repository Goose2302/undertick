import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { explorer, explorerParams } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => {
  const p = explorerParams.parse(Object.fromEntries(new URL(req.url).searchParams));
  return Response.json(await explorer(await getDb(), p));
});
