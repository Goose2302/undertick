/** Dati di prima che Undertick seguisse un gioco. Solo letture e medie vere: tra una e l'altra non si inventa niente. */
export interface PastPlayers { t: number; players: number; record: boolean; source: string; url: string }
/** Media di visite al giorno fra due totali letti. `source` è null quando i due estremi sono l'uscita del gioco e la nostra prima lettura. */
export interface PastVisits { from: number; to: number; perDay: number; source: string | null; url: string | null }
export interface VisitTotal { t: number; visits: number; source: string | null; url: string | null }

const DAY = 86_400;
/**
 * Visite medie al giorno fra totali consecutivi, dall'uscita (0 visite) alla prima lettura di Undertick.
 * Un totale che scende (Roblox a volte corregge) si salta. `from` è l'inizio del grafico: un tratto che sta
 * per più di metà fuori non dice com'è andato questo periodo, e non si disegna.
 */
export function pastVisits(totals: VisitTotal[], from: number): PastVisits[] {
  const out: PastVisits[] = [];
  let a: VisitTotal | null = null;
  for (const b of [...totals].sort((x, y) => x.t - y.t)) {
    if (!a) { a = b; continue; }
    if (b.visits < a.visits || b.t - a.t < DAY) continue;
    if (b.t - Math.max(a.t, from) >= (b.t - a.t) / 2) {
      const cited = b.source ? b : a;
      out.push({ from: Math.max(a.t, from), to: b.t, perDay: ((b.visits - a.visits) / (b.t - a.t)) * DAY, source: cited.source, url: cited.url });
    }
    a = b;
  }
  return out;
}

/**
 * Visite per ogni intervallo del grafico, dai totali letti. `seen` è l'ora dell'ultima lettura nell'intervallo.
 * Se fra due letture passa più di un intervallo (Undertick chiuso, gioco letto di rado) le visite sono di tutto quel tempo:
 * si mostra la media per intervallo, non la somma, che sembrerebbe un picco. `average` segna questi punti.
 */
export function visitsPerBucket(rows: { seen: number; total: number | null }[], bucketSec: number): { visits: number | null; average: boolean }[] {
  let prev: { seen: number; total: number } | null = null;
  return rows.map(({ seen, total }) => {
    if (total === null) return { visits: null, average: false };
    const from = prev, passed = from ? seen - from.seen : 0;
    prev = { seen, total };
    return from ? { visits: Math.max(0, total - from.total) * Math.min(1, bucketSec / Math.max(passed, 1)), average: passed > bucketSec * 1.5 } : { visits: null, average: false };
  });
}

/** Come il grafico disegna il passato: letture unite da un tratteggio, record come punti isolati, medie come tratti piatti. */
export interface Before { dots: [ms: number, value: number][]; records: [ms: number, value: number][]; steps: [ms: number, value: number | null][] }
export const playersBefore = (past: PastPlayers[], next?: [ms: number, value: number]): Before | undefined => {
  if (!past.length) return undefined;
  const of = (record: boolean) => past.filter((p) => p.record === record).map((p) => [p.t * 1000, p.players] as [number, number]);
  const dots = of(false);
  return { dots: dots.length && next ? [...dots, next] : dots, records: of(true), steps: [] };
};
/** Il valore è per intervallo del grafico, come i punti di Undertick. Il tratto è fitto, così il riquadro col valore segue il mouse. */
export const visitsBefore = (past: PastVisits[], bucketSec: number): Before | undefined => {
  if (!past.length) return undefined;
  const steps = past.flatMap((s) => {
    const v = (s.perDay * bucketSec) / DAY, n = Math.min(120, Math.max(1, Math.round((s.to - s.from) / DAY)));
    return [...Array.from({ length: n + 1 }, (_, i) => [(s.from + ((s.to - s.from) * i) / n) * 1000, v] as [number, number]), [s.to * 1000, null] as [number, null]];
  });
  return { dots: [], records: [], steps };
};
