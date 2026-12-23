/** Senza DATABASE_URL il worker vive nel processo web: PGlite ammette un solo processo per cartella. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.DATABASE_URL) return;
  const g = globalThis as unknown as { __undertickWorker?: boolean };
  if (g.__undertickWorker) return;
  g.__undertickWorker = true;
  const [{ getDb }, { getSource }, { startWorker }] = await Promise.all([import("./server/db"), import("./server/sources"), import("./worker/loops")]);
  startWorker(await getDb(), getSource());
  console.log("[worker] in-process");
}
