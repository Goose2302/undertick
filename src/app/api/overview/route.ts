import { getDb } from "@/server/db";
import { handler } from "@/server/api";
import { overview } from "@/server/queries";
import type { Overview } from "@/lib/types";
export const dynamic = "force-dynamic";
let memo: { at: number; value: Promise<Overview> } | null = null; // è la query più pesante: una ogni 10 s basta per tutti
export const GET = handler(async () => {
  if (!memo || Date.now() - memo.at > 10_000) {
    const value = getDb().then(overview);
    memo = { at: Date.now(), value };
    value.catch(() => { memo = null; });
  }
  return Response.json(await memo.value);
});
