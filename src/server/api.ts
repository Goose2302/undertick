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
const LOCAL = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;
/**
 * Le scritture accettano solo JSON dallo stesso sito: insieme al cookie SameSite=Strict blocca il CSRF.
 * Sul PC dell'utente deve essere locale anche l'indirizzo: un sito esterno può far puntare il suo dominio a 127.0.0.1
 * (DNS rebinding) e sembrare lo stesso sito. Con DATABASE_URL Undertick sta su un server, con il suo dominio.
 */
export function assertSameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (!process.env.DATABASE_URL && !LOCAL.test(req.headers.get("host") ?? "")) throw new OpenCloudError(403, "Request not allowed");
  if ((site && site !== "same-origin" && site !== "none") || !req.headers.get("content-type")?.startsWith("application/json"))
    throw new OpenCloudError(403, "Request not allowed");
}
