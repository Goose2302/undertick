/**
 * Prezzi dei game pass: di che tipo è un pass, quanto costa di solito e dove cade un prezzo scelto da chi legge.
 * I prezzi sono veri, letti da Roblox. Il tipo lo ricaviamo dal nome del pass, quindi è una nostra lettura.
 * Quanto vende un pass Roblox non lo dice: qui si vede cosa chiedono gli altri, mai quale prezzo rende di più.
 */
export const PASS_SIZES = [100, 1000, 10_000] as const;
/** Sotto questo numero di giochi un prezzo "tipico" non vuol dire niente e non si mostra. */
export const MIN_PASS_GAMES = 10;

const X2 = String.raw`\b(?:2\s?x|x\s?2|double|doble|duplo)\b`;
/** Vince la prima regola che corrisponde, quindi le più precise stanno in alto. */
export const KINDS = [
  { key: "vip", label: "VIP", re: /\bvip\b/ },
  { key: "starter", label: "Starter pack", re: /\bstarter/ },
  { key: "admin", label: "Admin commands", re: /\badmin\b|\bcommands?\b/ },
  { key: "luck", label: "Luck", re: /\bluck(?:y|ier)?\b/ },
  { key: "speed", label: "Speed and jump", re: /\bspeed\b|\bjump\b|\bcoil\b|\bsprint\b|\bstamina\b|\bfaster\b|\bfast (?:run|walk)/ },
  { key: "money2", label: "2x money", re: new RegExp(`${X2}.*\\b(?:cash|coins?|money|gems?|gold|bucks?|income|currency|credits?|diamonds?|tokens?|earnings?|profits?|dinero|dinheiro)\\b`) },
  { key: "xp2", label: "2x XP", re: new RegExp(`${X2}.*\\b(?:e?xp|experience|levels?)\\b`) },
  { key: "boost2", label: "Other 2x boosts", re: new RegExp(X2) },
  { key: "boost3", label: "3x and bigger boosts", re: /(?<![\d.])(?:[3-9]|\d{2,})\s?x\b|\bx\s?(?:[3-9]|\d{2,})\b|\btriple\b/ },
  { key: "auto", label: "Auto and AFK", re: /\bauto|\bafk\b/ },
  { key: "space", label: "Extra slots and storage", re: /\bslots?\b|\bstorage\b|\bbackpack\b|\binventory\b|\bequip(?:ped|s)?\b|\bcapacity\b/ },
  { key: "fly", label: "Flying", re: /\bfly(?:ing)?\b|\bcarpet\b|\bjetpack\b|\bwings?\b/ },
  { key: "weapon", label: "Weapons and tools", re: /\bguns?\b|\bminigun\b|\bswords?\b|\bkatana\b|\bhammer\b|\blaser\b|\brocket\b|\blauncher\b|\bbombs?\b|\bgrapple\b|\bhook\b|\bknife\b|\brifle\b|\bsniper\b|\brpg\b|\bweapons?\b|\bbat\b|\baxe\b|\bslap\b|\bhand\b/ },
  { key: "vehicle", label: "Vehicles", re: /\bcars?\b|\btrucks?\b|\bvehicles?\b|\bhelicopter\b|\bheli\b|\btanks?\b|\b(?:motor)?bikes?\b|\bmotorcycle\b|\bplanes?\b|\bboats?\b/ },
  { key: "music", label: "Music", re: /\bradio\b|\bboombox\b|\bmusic\b/ },
  { key: "look", label: "Looks and effects", re: /\bskins?\b|\btrails?\b|\bauras?\b|\bemotes?\b|\beffects?\b|\bcolou?rs?\b|\bcustomi[sz]ation\b|\bnametag\b|\bchat tag\b|\boutfits?\b/ },
  { key: "premium", label: "Premium and early access", re: /\bpremium\b|\bearly access\b|\b(?:season|battle) ?pass\b/ },
  { key: "donate", label: "Donations", re: /\bdonat|\btip jar\b|\bsupport(?:er)?\b/ },
] as const;
export type KindKey = (typeof KINDS)[number]["key"];

/** Il tipo di un pass dal suo nome, o NULL se il nome non lo dice. */
export function kindOf(name: string): KindKey | null {
  const s = name.normalize("NFKC").toLowerCase().replace(/_/g, " ");
  return KINDS.find((k) => k.re.test(s))?.key ?? null;
}

export const PRICE_STEPS = [1, 25, 50, 100, 150, 200, 300, 500, 1000, 2000] as const;
/** Quanti giochi stanno in ogni fascia di prezzo di PRICE_STEPS. L'ultima non ha un tetto. */
export function priceBars(prices: PriceCount[]): number[] {
  const out = PRICE_STEPS.map(() => 0);
  for (const [p, n] of prices) { const i = stepOf(p); if (i >= 0) out[i]! += n; }
  return out;
}
export const stepOf = (price: number) => PRICE_STEPS.findLastIndex((s) => price >= s);

/** Un prezzo e quanti giochi lo hanno, dal più basso. */
export type PriceCount = [price: number, games: number];
export interface PriceStats { games: number; low: number; mid: number; high: number; prices: PriceCount[] }
/** Il prezzo di mezzo. Con un numero pari di prezzi si prende il più basso dei due centrali, così è sempre un prezzo che esiste davvero. */
const at = (sorted: number[], q: number) => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)]!;
export const middle = (prices: number[]) => at([...prices].sort((a, b) => a - b), 0.5);

/** Metà dei giochi sta tra `low` e `high`. Riceve un prezzo per gioco, così chi vende 50 pass non pesa più degli altri. */
export function priceStats(perGame: number[]): PriceStats | null {
  if (perGame.length < MIN_PASS_GAMES) return null;
  const s = [...perGame].sort((a, b) => a - b), count = new Map<number, number>();
  for (const p of s) count.set(p, (count.get(p) ?? 0) + 1);
  return { games: s.length, low: at(s, 0.25), mid: at(s, 0.5), high: at(s, 0.75), prices: [...count] };
}

/** Dove cade un prezzo: percentuale di giochi che chiedono di più, uguale e di meno. */
export function comparePrice(prices: PriceCount[], price: number): { more: number; same: number; less: number } {
  let more = 0, same = 0, less = 0;
  for (const [p, n] of prices) if (p > price) more += n; else if (p < price) less += n; else same += n;
  const all = more + same + less || 1;
  return { more: more / all * 100, same: same / all * 100, less: less / all * 100 };
}

const SCALE_FROM = 5, SCALE_TO = 10_000;
/** Dove sta un prezzo su una scala da 0 a 100, da 5 a 10.000 Robux in proporzione: tra 50 e 100 c'è lo stesso spazio che tra 500 e 1.000. */
export const priceToScale = (p: number) => Math.min(100, Math.max(0, Math.log(Math.max(p, SCALE_FROM) / SCALE_FROM) / Math.log(SCALE_TO / SCALE_FROM) * 100));
export const scaleToPrice = (s: number) => { const v = SCALE_FROM * (SCALE_TO / SCALE_FROM) ** (s / 100), m = v < 100 ? 1 : v < 1000 ? 10 : 100; return Math.round(v / m) * m; };

export interface Offer { pass: string; price: number }
/** Il listino di un gioco ridotto a un'offerta per tipo, con il prezzo di mezzo se ne vende più d'uno. "all" sono tutti i pass insieme. Vuoto se non vende niente. */
export function shopOffers(passes: [name: string, price: number][]): Map<KindKey | "all", Offer> {
  const by = new Map<KindKey | "all", [string, number][]>(), list = passes.filter(([, price]) => price > 0);
  if (list.length) by.set("all", list);
  for (const pass of list) { const kind = kindOf(pass[0]); if (kind) by.set(kind, [...(by.get(kind) ?? []), pass]); }
  return new Map([...by].map(([kind, own]) => { const price = middle(own.map(([, p]) => p)); return [kind, { pass: own.find(([, p]) => p === price)![0], price }]; }));
}

export type Where = "below" | "usual" | "above";
/** Rispetto alla metà centrale dei giochi. Gli estremi contano come prezzi soliti. */
export const whereIs = (price: number, s: Pick<PriceStats, "low" | "high">): Where => (price < s.low ? "below" : price > s.high ? "above" : "usual");

/** Con meno giochi simili di così i tipi di pass non arrivano quasi mai a MIN_PASS_GAMES: si passa a un gruppo più largo. */
export const MIN_SHOPS = 40;
/** Un tipo "manca" solo se lo vende almeno questa percentuale dei giochi simili. */
export const MISSING_SHARE = 15;
