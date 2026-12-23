import { getDb } from "../server/db.ts";
import { getSource } from "../server/sources/index.ts";
import { startWorker } from "./loops.ts";

if (!process.env.DATABASE_URL) {
  console.error("Il worker separato richiede DATABASE_URL. Senza, il worker gira già dentro npm run dev.");
  process.exit(1);
}
const db = await getDb();
const stop = startWorker(db, getSource());
console.log("[worker] avviato");
for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, async () => { await stop(); await db.close(); process.exit(0); });
