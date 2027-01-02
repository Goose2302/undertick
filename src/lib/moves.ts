/** L'ultimo numero visto di un gioco, con il momento della lettura. */
export type Seen = { n: number; at: number };
/** I giochi della parete si leggono ogni 5-15 minuti: oltre mezz'ora ci sono state letture mancate. */
const NEAR = 30 * 60_000;

/**
 * Il cambio fra due letture vicine. Dopo una pausa, o con i numeri iniziali del catalogo, la lettura di prima è vecchia
 * di ore o giorni: la differenza non è successa adesso e non va mostrata come una mossa appena arrivata.
 */
export function moveBetween(old: Seen | undefined, now: Seen): { from: number; to: number } | null {
  return old && old.n !== now.n && now.at > old.at && now.at - old.at <= NEAR ? { from: old.n, to: now.n } : null;
}
