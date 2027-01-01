/**
 * Come partono i giochi nuovi. Le visite totali di un gioco si confrontano con quelle dei giochi che alla stessa età
 * hanno già almeno HIT_PLAYERS giocatori. È una fotografia di oggi, non una previsione: ogni gioco conta una volta,
 * con la sua età all'ultima lettura. L'età parte dalla data di creazione su Roblox, l'unica che Roblox pubblica.
 */
import { MIN_PLAYERS, STARTED_VISITS } from "./success.ts";

export const HIT_PLAYERS = MIN_PLAYERS;
export const LAUNCH_DAYS = 90;
/** "Stessa età" è in proporzione: a 10 giorni valgono i giochi da 7,4 a 13,5 giorni. */
export const AGE_BAND = 1.35;
/** Sotto questo numero di giochi la fascia non si calcola. */
export const MIN_PEERS = 10;
/** Visite "simili": da due terzi a una volta e mezza. */
export const VISITS_BAND = 1.5;
export const MIN_SIMILAR = 20;
/** Serve leggere anche i giochi poco più vecchi di 90 giorni, per il confronto degli ultimi giorni. */
export const READ_DAYS = LAUNCH_DAYS * AGE_BAND;

/** Età in giorni e visite totali alla stessa lettura. */
export interface Start { id: number; age: number; visits: number }
export interface Bench { n: number; low: number; mid: number; high: number }

const near = (day: number) => (g: { age: number }) => g.age >= day / AGE_BAND && g.age <= day * AGE_BAND;
function quantile(sorted: number[], p: number): number {
  const at = (sorted.length - 1) * p, i = Math.floor(at);
  return sorted[i]! + ((sorted[i + 1] ?? sorted[i]!) - sorted[i]!) * (at - i);
}

/** La metà centrale delle visite dei successi a quell'età, o null se sono troppo pochi. */
export function bench(hits: readonly Start[], day: number): Bench | null {
  const v = hits.filter(near(day)).map((g) => g.visits).sort((a, b) => a - b);
  return v.length < MIN_PEERS ? null : { n: v.length, low: quantile(v, 0.25), mid: quantile(v, 0.5), high: quantile(v, 0.75) };
}

/** Quante volte le visite di ogni gioco superano quelle tipiche degli altri successi della sua età, o null se sono troppo pochi. Come `bench` senza il gioco stesso, ma ordina una volta sola. */
export function paces(games: readonly Start[], hits: readonly Start[]): (number | null)[] {
  const sorted = [...hits].sort((a, b) => a.visits - b.visits);
  return games.map((g) => {
    const low = g.age / AGE_BAND, high = g.age * AGE_BAND, v: number[] = [];
    for (const x of sorted) if (x.age >= low && x.age <= high && x.id !== g.id) v.push(x.visits);
    return v.length < MIN_PEERS ? null : g.visits / quantile(v, 0.5);
  });
}

/** Un punto al giorno, dal primo giorno con abbastanza giochi. */
export function benchCurve(hits: readonly Start[]): ({ day: number } & Bench)[] {
  return Array.from({ length: LAUNCH_DAYS }, (_, i) => i + 1).flatMap((day) => { const b = bench(hits, day); return b ? [{ day, ...b }] : []; });
}

export interface Standing extends Bench {
  /** Percentuale dei successi della stessa età con meno visite. */
  ahead: number;
  /** Giochi con età e visite simili, e quanti fra loro sono successi. Null dove nel catalogo ne mancano troppi. */
  similar: { games: number; hits: number } | null;
}
/** Dove sta un gioco di `day` giorni con `visits` visite. `skip` è il gioco stesso, che non si confronta con sé. `rest` sono i giochi che non sono successi, da STARTED_VISITS visite in su. */
export function standing(hits: readonly Start[], rest: readonly (readonly [age: number, visits: number])[], day: number, visits: number, skip?: number): Standing | null {
  const peers = hits.filter((g) => g.id !== skip), b = bench(peers, day);
  if (!b) return null;
  const same = peers.filter(near(day)), low = visits / VISITS_BAND, high = visits * VISITS_BAND, close = (v: number) => v >= low && v <= high, isNear = near(day);
  const won = same.filter((g) => close(g.visits)).length, games = won + rest.filter(([age, v]) => close(v) && isNear({ age })).length;
  return { ...b, ahead: same.filter((g) => g.visits < visits).length / same.length * 100, similar: low >= STARTED_VISITS && games >= MIN_SIMILAR ? { games, hits: won } : null };
}

/** Una frase sola sul risultato, senza promesse. */
export function verdict(visits: number, b: Bench): string {
  return visits >= b.high ? "Faster start than most hits" : visits >= b.mid ? "On the pace of a hit, upper half" : visits >= b.low ? "On the pace of a hit, lower half" : visits >= b.low / 3 ? "Slower start than most hits" : "Far behind the usual hit";
}

const STEPS = 100, LOW = 3, DECADES = 5; // cursore delle visite: da 1.000 a 100 milioni
export const VISIT_STEPS = STEPS;
export function visitsAt(step: number): number {
  const v = 10 ** (LOW + step / STEPS * DECADES), m = 10 ** (Math.floor(Math.log10(v) + 1e-9) - 1);
  return Math.round(v / m) * m;
}
export const stepOf = (visits: number) => Math.min(STEPS, Math.max(0, Math.round((Math.log10(Math.max(1, visits)) - LOW) / DECADES * STEPS)));

/** Età all'ultima lettura, se il gioco è ancora nei primi 90 giorni e le visite si conoscono. */
export function launchAge(g: { createdAt: string | null; lastSyncAt: string | null; visits: number | null }): number | null {
  if (!g.createdAt || !g.lastSyncAt || g.visits === null) return null;
  const age = (Date.parse(g.lastSyncAt) - Date.parse(g.createdAt)) / 86_400_000;
  return age > 0 && age <= LAUNCH_DAYS ? age : null;
}
