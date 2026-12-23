/**
 * Stima del revenue giornaliero di un gioco.
 *
 * Roblox non pubblica gli incassi dei singoli giochi: nessun sito li ha. Si stima da due dati veri,
 * le visite e i prezzi dei game pass. È lo stesso metodo che RoTrack descrive su rotrack.io/methodology,
 * qui riscritto e applicato ai dati raccolti da Undertick.
 *
 *   Robux incassati = visite al giorno × quota di visite che compra × spesa × 70%
 *   USD             = Robux incassati × 0,0038
 *
 * - visite al giorno: differenza tra due letture del contatore ufficiale. Se la seconda lettura manca ancora,
 *   si parte dai giocatori connessi e dal rapporto visite/giocatori misurato sul catalogo.
 * - quota che compra: 0,12% · 0,35% · 1% (minimo, centro, massimo), taratura pubblicata da RoTrack.
 * - spesa: prezzo mediano dei game pass in vendita, tra 49 e 499 Robux; 199 se il gioco non ne vende.
 * - ordine vero: per i giochi nella classifica Top Earning di Roblox la stima viene corretta finché rispetta
 *   quell'ordine (fitToRank); chi è fuori classifica resta sotto l'ultimo che c'è (underCap). RoTrack questo passaggio non lo descrive.
 * - tipo di gioco: −30% per i formati dove si compra poco, +30% per quelli a progressione.
 */
export const CONVERSION = { low: 0.0012, mid: 0.0035, high: 0.01 };
export const DEV_SHARE = 0.7;
export const DEVEX_RATE = 0.0038;
export const DEFAULT_BASKET = 199;
const PROGRESSION = new Set(["Tycoon", "Incremental Simulator", "Idle", "Action RPG", "Turn-based RPG", "Open World & Survival RPG", "Pet Care"]);
const LIGHT = new Set(["Quiz", "Story", "Escape", "Classic Obby", "Tower Obby", "Runner", "Showcase & Hub", "Coloring & Drawing", "Word", "Escape Room", "Video"]);

/** Visite al giorno per giocatore connesso, mediana di 4.363 giochi letti due volte il 23 dicembre 2026. */
export const VISITS_PER_PLAYER: [minCcu: number, ratio: number][] = [[100_000, 81], [10_000, 112], [1_000, 120], [100, 137], [0, 169]];
export const visitsFromPlayers = (ccu: number) => ccu * VISITS_PER_PLAYER.find(([min]) => ccu >= min)![1];

export function formatFactor(genre: string | null, sub: string | null): number {
  if (sub && PROGRESSION.has(sub)) return 1.3;
  if ((sub && LIGHT.has(sub)) || genre === "Obby & Platformer") return 0.7;
  return 1;
}
export const basket = (median: number | null) => (median === null ? DEFAULT_BASKET : Math.min(499, Math.max(49, median)));

export type Basis = 0 | 1 | 2;
export const BASIS_LABEL: Record<Basis, string> = { 2: "visits measured over 24 hours", 1: "visits measured over a few hours", 0: "visits inferred from players" };
export interface RevenueInput { visitsDay: number | null; passMedian: number | null; genre: string | null; sub: string | null }
export interface RevenueEstimate { low: number; mid: number; high: number } // USD al giorno

export function estimateDailyRevenue(i: RevenueInput): RevenueEstimate | null {
  if (i.visitsDay === null || !Number.isFinite(i.visitsDay) || i.visitsDay < 0) return null;
  const perSale = i.visitsDay * basket(i.passMedian) * formatFactor(i.genre, i.sub) * DEV_SHARE * DEVEX_RATE;
  return { low: perSale * CONVERSION.low, mid: perSale * CONVERSION.mid, high: perSale * CONVERSION.high };
}
/** Dalla stima in dollari al giorno agli acquisti: Robux spesi (prima della quota di Roblox) diviso la spesa per acquisto. */
export const purchasesPerDay = (usd: number, passMedian: number | null) => usd / (DEV_SHARE * DEVEX_RATE) / basket(passMedian);
/** Acquisti stimati in un'ora per ogni giocatore connesso. NULL se mancano la stima o i giocatori. */
export function purchaseRate(rev: RevenueEstimate | null, passMedian: number | null, ccu: number | null): RevenueEstimate | null {
  if (!rev || !ccu || ccu <= 0) return null;
  const f = (v: number) => purchasesPerDay(v, passMedian) / 24 / ccu;
  return { low: f(rev.low), mid: f(rev.mid), high: f(rev.high) };
}
/**
 * Roblox pubblica l'ordine vero dei giochi per Robux spesi negli ultimi 7 giorni (classifica Top Earning),
 * non le cifre. Date le stime in quell'ordine, le sposta finché non lo contraddicono: chi sta sopra non può
 * incassare meno di chi sta sotto. Prima una regressione isotona sui logaritmi, che fonde i vicini fuori
 * ordine; poi, dove ci sono abbastanza giochi, metà strada verso la curva che meglio lega incasso e posizione,
 * così i gruppi fusi tornano distinti. Il livello medio della classifica resta quello del modello.
 */
export function fitToRank(estimates: number[]): number[] {
  const groups: { sum: number; n: number }[] = [];
  for (const e of estimates) {
    groups.push({ sum: Math.log(Math.max(e, 0.01)), n: 1 });
    while (groups.length > 1) {
      const b = groups.at(-1)!, a = groups.at(-2)!;
      if (a.sum / a.n >= b.sum / b.n) break;
      a.sum += b.sum; a.n += b.n; groups.pop();
    }
  }
  const iso = groups.flatMap((g) => Array<number>(g.n).fill(g.sum / g.n)), n = iso.length;
  if (n < 10) return iso.map(Math.exp);
  const x = iso.map((_, i) => Math.log(i + 1)), mx = x.reduce((a, b) => a + b) / n, my = iso.reduce((a, b) => a + b) / n;
  const slope = x.reduce((s, v, i) => s + (v - mx) * (iso[i]! - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0); // mai positiva: iso non cresce
  return iso.map((v, i) => Math.exp((v + my + slope * (x[i]! - mx)) / 2));
}
/**
 * Un gioco molto giocato che non compare in Top Earning incassa per forza meno dell'ultimo in classifica.
 * La stima si avvicina a quel tetto senza raggiungerlo; molto sotto il tetto resta com'è.
 */
export function underCap(mid: number, cap: number): number {
  const from = cap * 0.3, over = mid - from, room = cap - from;
  return over <= 0 ? mid : from + (room * over) / (over + room);
}

export function medianPrice(prices: number[]): number | null {
  const p = prices.filter((x) => x > 0).map((x) => Math.min(x, 1_000_000_000)).sort((a, b) => a - b);
  if (!p.length) return null;
  const m = p.length >> 1;
  return p.length % 2 ? p[m]! : Math.round((p[m - 1]! + p[m]!) / 2);
}
