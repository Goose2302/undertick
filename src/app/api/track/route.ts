import { z } from "zod";
import { placeFromLink } from "@/lib/roblox-link";
import { getDb } from "@/server/db";
import { assertSameOrigin, handler } from "@/server/api";
import { enqueueUniverses, ingestBatch, saveStores } from "@/server/ingest/ingest";
import { OpenCloudError } from "@/server/opencloud/client";
import { getSource } from "@/server/sources";
export const dynamic = "force-dynamic";

/** Aggiunge giochi al catalogo da un link Roblox, da un ID o da una ricerca testuale. */
export const POST = handler(async (req: Request) => {
  assertSameOrigin(req);
  const { input } = z.object({ input: z.string().trim().min(2).max(300) }).parse(await req.json());
  const src = getSource(), db = await getDb();
  const place = placeFromLink(input);
  let ids: number[];
  try {
    if (place) ids = [await src.placeToUniverse(Number(place))].filter((x): x is number => x !== null);
    // Un numero può essere un place ID o un universe ID: si prova prima come place.
    else if (/^\d{4,16}$/.test(input)) ids = [(await src.placeToUniverse(Number(input))) ?? Number(input)];
    else ids = (await src.search(input)).map((g) => g.id);
    if (!ids.length) return Response.json({ found: 0, ids: [] });
    const games = await src.fetchGames(ids.slice(0, 50));
    const ok = games.map((g) => g.id);
    await enqueueUniverses(db, ok, place || ids.length === 1 ? "manual" : "search");
    await ingestBatch(db, ok, games);
    if (ok.length === 1) await saveStores(db, [{ id: ok[0]!, passes: await src.passes(ok[0]!) }]).catch(() => {}); // il prezzo può arrivare dopo
    return Response.json({ found: ok.length, ids: ok });
  } catch (e) {
    console.error("[track]", e);
    throw new OpenCloudError(502, "Roblox is not responding right now. Try again soon");
  }
});
