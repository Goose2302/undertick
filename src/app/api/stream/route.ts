import { getDb } from "@/server/db";
export const dynamic = "force-dynamic";

/** Feed live in Server-Sent Events. Un commento ogni 20 s tiene aperta la connessione attraverso i proxy. */
export async function GET(req: Request) {
  const db = await getDb();
  const enc = new TextEncoder();
  let stop = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(ctl) {
      const send = (s: string) => {
        if ((ctl.desiredSize ?? 0) < -500) return stop(); // client fermo: si chiude e il browser si ricollega
        try { ctl.enqueue(enc.encode(s)); } catch { stop(); }
      };
      const off = db.subscribe((m) => send(`data: ${m}\n\n`));
      const beat = setInterval(() => send(": ping\n\n"), 20_000);
      stop = () => { off(); clearInterval(beat); try { ctl.close(); } catch { /* già chiuso */ } };
      req.signal.addEventListener("abort", () => stop());
      send("retry: 3000\n\n");
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" } });
}
