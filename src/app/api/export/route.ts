import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { explorerParams, exportCsv } from "@/server/queries";
export const dynamic = "force-dynamic";
export const GET = handler(async (req: Request) => {
  const csv = await exportCsv(await getDb(), explorerParams.parse(Object.fromEntries(new URL(req.url).searchParams)));
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="undertick-${new Date().toISOString().slice(0, 10)}.csv"` } });
});
