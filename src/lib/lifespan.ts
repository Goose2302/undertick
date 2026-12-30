/**
 * Quanto durano i giochi. Si prendono quelli che hanno superato un certo numero di visite, cioè che un pubblico l'hanno
 * avuto, e si conta quanti ne hanno ancora, per età. È una fotografia di oggi: i giochi di un mese e quelli di due anni
 * sono giochi diversi, non gli stessi seguiti nel tempo.
 */
import { against, type Against } from "./names.ts";

const YEAR = 365;
/** Fasce d'età in giorni, dall'inizio compreso alla fine esclusa. */
export const AGES = [
  { to: 30, label: "Under 1 month", short: "<1 mo" }, { to: 90, label: "1 to 3 months", short: "1–3 mo" }, { to: 180, label: "3 to 6 months", short: "3–6 mo" }, { to: YEAR, label: "6 to 12 months", short: "6–12 mo" },
  { to: 2 * YEAR, label: "1 to 2 years", short: "1–2 yr" }, { to: 3 * YEAR, label: "2 to 3 years", short: "2–3 yr" }, { to: 5 * YEAR, label: "3 to 5 years", short: "3–5 yr" }, { to: Infinity, label: "Over 5 years", short: "5+ yr" },
] as const;
/** Le fasce del confronto fra sottogeneri: abbastanza vecchi da essersi svuotati, abbastanza recenti da somigliare a quelli di oggi. */
export const GROWN = [4, 5] as const;
export const YOUNG = [1] as const;
export const REACHES = [1e6, 3e6, 1e7] as const;
/** Quanti giocatori servono per dire che un gioco è ancora vivo. */
export const ALIVE = [10, 100, 1000] as const;
/** Sotto questo numero di giochi una percentuale non si mostra. */
export const MIN_BAR = 20;
export const MIN_LIFE = 30; // lo stesso minimo di `against`
/** Un aggiornamento negli ultimi giorni conta come "ci lavorano ancora". */
export const TENDED_DAYS = 30;

/** Giochi con lo stesso sottogenere (posizione in `themes`, −1 se manca), fascia d'età, visite raggiunte, giocatori (0 = meno di 10, 3 = da 1.000), aggiornati di recente. */
export type LifeCell = [theme: number, age: number, reach: number, size: number, tended: 0 | 1, games: number];
export interface Tally { games: number; alive: number }
/** Soglie scelte: posizioni in REACHES e in ALIVE. */
export interface LifeRule { reach: number; alive: number }

export const shareOf = (t: Tally) => (t.games ? t.alive / t.games * 100 : 0);
/** Un punto per fascia d'età. `theme` null vuol dire tutti i giochi, anche quelli senza sottogenere. */
export function lifeCurve(cells: readonly LifeCell[], theme: number | null, rule: LifeRule): Tally[] {
  const out = AGES.map(() => ({ games: 0, alive: 0 }));
  for (const [t, age, reach, size, , games] of cells) {
    if ((theme !== null && t !== theme) || reach < rule.reach) continue;
    out[age]!.games += games; if (size > rule.alive) out[age]!.alive += games;
  }
  return out;
}
export const pool = (curve: readonly Tally[], ages: readonly number[]): Tally =>
  ages.reduce((sum, i) => ({ games: sum.games + curve[i]!.games, alive: sum.alive + curve[i]!.alive }), { games: 0, alive: 0 });
/** Rispetto alla media, solo quando lo scarto non può essere un caso. Null con troppo pochi giochi. */
export const lasting = (t: Tally, all: Tally): Against | null => against({ started: t.games, hits: t.alive }, { started: all.games, hits: all.alive });

export interface ThemeLife { theme: number; grown: Tally; young: Tally; side: Against }
/** I sottogeneri con abbastanza giochi di 1–3 anni, da quello che dura di più. */
export function themeLives(cells: readonly LifeCell[], themes: number, rule: LifeRule): ThemeLife[] {
  const all = pool(lifeCurve(cells, null, rule), GROWN), by = Array.from({ length: themes }, () => [] as LifeCell[]);
  for (const c of cells) by[c[0]]?.push(c);
  return by.flatMap((own, theme) => {
    const curve = lifeCurve(own, theme, rule), grown = pool(curve, GROWN), side = lasting(grown, all);
    return side ? [{ theme, grown, young: pool(curve, YOUNG), side }] : [];
  }).sort((a, b) => shareOf(b.grown) - shareOf(a.grown) || b.grown.games - a.grown.games);
}

/** Fra i giochi con più di un anno, quanti sono stati aggiornati da poco, divisi per quanti giocatori hanno. Dal più vuoto al più pieno. */
export function tendedBySize(cells: readonly LifeCell[], theme: number | null, reach: number): Tally[] {
  const out = [0, ...ALIVE].map(() => ({ games: 0, alive: 0 }));
  for (const [t, age, r, size, tended, games] of cells) {
    if ((theme !== null && t !== theme) || r < reach || age < GROWN[0]) continue;
    out[size]!.games += games; if (tended) out[size]!.alive += games;
  }
  return out;
}
