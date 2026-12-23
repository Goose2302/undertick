import { ZodError } from "zod";
import { OpenCloudError } from "./opencloud/client.ts";

/** Avvolge un handler: errori di input 400, errori Open Cloud col loro stato, il resto 500 senza dettagli interni. */
export const handler = <A extends unknown[]>(fn: (...a: A) => Promise<Response>) => async (...a: A): Promise<Response> => {
  try { return await fn(...a); }
  catch (e) {
    if (e instanceof ZodError) return Response.json({ error: "Invalid parameters" }, { status: 400 });
    if (e instanceof OpenCloudError) return Response.json({ error: e.message }, { status: e.status >= 400 && e.status < 600 ? e.status : 502 });
    console.error("[api]", e);
    return Response.json({ error: "Internal error, try again" }, { status: 500 });
  }
};
/** Le scritture accettano solo JSON dallo stesso sito: insieme al cookie SameSite=Strict blocca il CSRF. */
export function assertSameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if ((site && site !== "same-origin" && site !== "none") || !req.headers.get("content-type")?.startsWith("application/json"))
    throw new OpenCloudError(403, "Request not allowed");
}
