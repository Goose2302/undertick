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
 * - ordine vero: per i giochi nella classifica Top Earning di Roblox (quasi 500) questo calcolo non si usa: la cifra viene
 *   dalla posizione (earningAtRank). Chi è fuori classifica resta sotto l'ultimo che c'è (underCap).
 * - non contati: gli annunci all'ingresso dei giochi gratuiti, partiti il 15 dicembre 2026. Roblox dà il 70% allo sviluppatore
 *   ma non ha pubblicato quanto rendono.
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
 * Quanto incassa al giorno chi sta in una certa posizione di Top Earning.
 *
 * Roblox pubblica l'ordine vero dei giochi per Robux spesi negli ultimi 7 giorni, non le cifre. Pubblica però quanto
 * ricevono i creator: da luglio 2025 a giugno 2026 circa 1,7 miliardi di dollari, in media 65,7 milioni ai primi 10,
 * 10,8 ai primi 100 e 1,4 ai primi 1.000 (RDC 2026). La curva è quella che, sommando i giochi di ogni creator,
 * ridà quelle fasce: tarata sulle prime due, torna anche sulla terza. `dev/taratura.ts` rifà il conto.
 * Il totale è quello dell'ultimo trimestre pubblicato, da aggiornare a ogni trimestrale: basta cambiare CREATOR_PAYOUT_DAY.
 *
 * Limiti: i pagamenti ai creator contano anche gli oggetti per avatar e i premi per il tempo di gioco (stima un po' alta),
 * ma non i Robux tenuti o spesi in pubblicità (stima un po' bassa). Il distacco vero fra due posizioni vicine non si conosce.
 */
export const CREATOR_PAYOUT_DAY = 403e6 / 92; // terzo trimestre 2026
export const RANK_CURVE = { share: 0.271, shift: 1, exp: 1.25 };
export const earningAtRank = (rank: number) => CREATOR_PAYOUT_DAY * RANK_CURVE.share * (rank + RANK_CURVE.shift) ** -RANK_CURVE.exp;
/** Per chi è in classifica l'intervallo va da metà al doppio: è quanto si allargano le curve che ridanno le stesse fasce. */
export const RANK_RANGE = 2;
/**
 * Un gioco molto giocato che non compare in Top Earning incassa per forza meno dell'ultimo in classifica.
 * La stima si avvicina a quel tetto senza raggiungerlo; molto sotto il tetto resta com'è.
 */
export function underCap(mid: number, cap: number): number {
  const from = cap * 0.3, over = mid - from, room = cap - from;
  return over <= 0 ? mid : from + (room * over) / (over + room);
}

/**
 * Quanto ha guadagnato un gioco dall'uscita.
 *
 * Il totale delle visite è vero e parte dal giorno dell'uscita. Quello che non si sa è quanto rendeva ogni visita in passato:
 *
 *   ultimi 12 mesi = stima al giorno, in media nel tempo (averageDay) × 365 (o i giorni dall'uscita), mai più delle visite che il gioco ha davvero
 *   prima          = visite rimaste × resa a metà strada (media geometrica) fra quella di oggi e quella tipica del formato
 *
 * Si può usare la resa di oggi anche per gli anni passati perché quella media di Roblox è quasi ferma: diviso le ore giocate,
 * ai creator sono andati 1,30 centesimi l'ora nel 2021, 1,23 nel 2023, 1,26 nel 2024, 1,21 nel 2025 e 1,19 nel terzo trimestre 2026.
 * La metà strada serve ai giochi in classifica: chi è primo oggi non lo è sempre stato, e chi è sceso prima rendeva di più.
 * Controllo: la somma di tutto il catalogo sta sotto quanto Roblox ha pagato ai creator dal 2018 (`dev/taratura.ts`).
 */
export interface EarnedInput extends Omit<RevenueInput, "visitsDay"> { visits: number | null; visitsDay: number | null; ageDays: number | null; day: number | null; ranked: boolean }
export interface Earned extends RevenueEstimate { recent: { days: number; visits: number; usd: number }; before: { visits: number; usd: number } }
export const RECENT_DAYS = 365;
export function earnedSinceRelease(i: EarnedInput): Earned | null {
  if (i.visits === null || i.day === null) return null;
  const usual = estimateDailyRevenue({ ...i, visitsDay: 1 })!.mid, pace = i.visitsDay ?? 0;
  const now = pace > 0 && i.day > 0 ? i.day / pace : usual;
  const days = Math.min(RECENT_DAYS, Math.max(0, i.ageDays ?? RECENT_DAYS)), visits = Math.min(i.visits, pace * days);
  const recent = { days, visits, usd: visits * now }, rest = i.visits - visits, before = { visits: rest, usd: rest * Math.sqrt(now * usual) };
  const [lo, hi] = i.ranked ? [1 / RANK_RANGE, RANK_RANGE] : [CONVERSION.low / CONVERSION.mid, CONVERSION.high / CONVERSION.mid];
  const gap = Math.exp(Math.abs(Math.log(now / usual)) / 2); // quanto la metà strada dista dalle due rese
  return { low: recent.usd * lo + before.usd * Math.min(lo, 1 / gap), mid: recent.usd + before.usd, high: recent.usd * hi + before.usd * Math.max(hi, gap), recent, before };
}
/**
 * Media nel tempo della stima al giorno. In Top Earning due posti in più o in meno possono raddoppiare la cifra di oggi,
 * ma non quello che un gioco ha guadagnato in anni. La prima lettura vale 7 giorni, come la classifica di Roblox. Poi ogni
 * lettura pesa per il tempo passato dalla precedente, fino a 7 giorni se Undertick è rimasto chiuso. La media copre circa 90 giorni.
 */
export interface DayAverage { usd: number; days: number }
export const AVERAGE_DAYS = 90, READING_DAYS = 7;
export function averageDay(prev: DayAverage | null, usd: number, passed: number): DayAverage {
  const weight = Math.min(READING_DAYS, Math.max(0, passed));
  // Alla prima lettura la classifica può arrivare un attimo dopo: finché non passa tempo, vale la stima più recente.
  if (!prev || (weight === 0 && prev.days <= READING_DAYS)) return { usd, days: READING_DAYS };
  const days = Math.min(AVERAGE_DAYS, prev.days + weight);
  return { usd: prev.usd + ((usd - prev.usd) * weight) / days, days };
}
export const ageInDays = (createdAt: string | Date | null, now = Date.now()) => (createdAt ? (now - new Date(createdAt).getTime()) / 86_400_000 : null);

export function medianPrice(prices: number[]): number | null {
  const p = prices.filter((x) => x > 0).map((x) => Math.min(x, 1_000_000_000)).sort((a, b) => a - b);
  if (!p.length) return null;
  const m = p.length >> 1;
  return p.length % 2 ? p[m]! : Math.round((p[m - 1]! + p[m]!) / 2);
}
