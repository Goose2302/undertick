import type { KindKey, PriceStats, Where } from "./passes.ts";
import type { Basis } from "./revenue.ts";
import type { CreatorKey } from "./studio.ts";
import type { LifeCell } from "./lifespan.ts";
import type { Parts } from "./success.ts";
import type { Stretch } from "./steady.ts";

import type { PastPlayers, PastVisits } from "./past.ts";
export const TIMEFRAMES = ["24h", "7d", "30d", "6m", "12m", "ALL"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];
export const TIERS = ["zero", "low", "mid", "high"] as const;
export type Tier = (typeof TIERS)[number];

export type Activity = "live" | "zero" | "dormant" | "dead" | "unknown";
export type SortKey = "playing" | "delta" | "visits" | "vday" | "revenue" | "rating" | "age" | "updated" | "name" | "peak" | "earned";

/** Un picco pubblicato da altri. Con since e until diversi si conosce solo il periodo, con atLeast solo la cifra minima. */
export interface PeakRecord { players: number; atLeast: boolean; since: string; until: string; source: string; url: string }

export interface ExplorerRow {
  id: number; placeId: number | null; name: string; creator: string | null; by: CreatorKey | null; icon: string | null;
  genre: string | null; sub: string | null; maxPlayers: number | null; price: number | null; favorites: number | null;
  createdAt: string | null; updatedAt: string | null; firstSampleAt: string | null; lastSyncAt: string | null;
  playing: number | null; visits: number | null; visitsDay: number | null; like: number | null; avg24: number | null;
  /** Il picco più alto che si conosce, e quello letto da Undertick. `record` c'è solo quando il più alto viene da un'altra fonte. */
  peak: number | null; peakSeen: number | null; peakSeenAt: string | null; record: PeakRecord | null;
  /** deltaFrom è valorizzato quando il confronto parte da meno di un giorno fa. */
  delta: number | null; deltaFrom: string | null; activity: Activity;
  rev: { low: number; mid: number; high: number; basis: Basis; factor: number | null } | null; // USD al giorno
  earned: { low: number; mid: number; high: number; pace: number | null; day: number | null } | null; // USD dall'uscita, con le visite al giorno e la stima media al giorno usate per il conto
  passMedian: number | null;
  spark: (number | null)[];
}
export interface ExplorerPage { rows: ExplorerRow[]; total: number; nextOffset: number | null }

/** `average`: le letture prima mancavano, quindi `visits` è la media di quel periodo e non il conto di questo intervallo. */
export interface Point { t: number; avg: number; max: number; visits: number | null; average: boolean }
export interface GameEvent { t: number; kind: "update" | "breakout" | "rename"; payload: Record<string, unknown> }
export interface Series { id: number; name: string; tf: Timeframe; bucketSec: number; points: Point[]; events: GameEvent[]; requestedFrom: number | null; historyFrom: number | null;
  /** Prima di Undertick: letture singole di giocatori e visite medie fra due totali. Vuoti su 24h. */
  pastPlayers: PastPlayers[]; pastVisits: PastVisits[] }

/** Ultima ora per il grafico live. `now` è l'orologio del server, `readAt` l'ultima lettura riuscita. */
export interface LiveLine { now: number; readAt: number | null; line: Stretch[] }

export interface GameDetail {
  game: ExplorerRow;
  store: { passes: [name: string, price: number][]; at: string } | null;
  ranks: { id: string; name: string; rank: number }[];
  place: { playing: number; revenue: number; games: number };
  similar: ExplorerRow[];
}
export interface ShopItem { kind: "pass" | "product"; id: number; name: string; price: number; createdAt: string | null }
export interface ItemChange { at: string; kind: ShopItem["kind"]; id: number; name: string; change: "new" | "price" | "gone"; old: number | null; now: number | null }
export interface GameItems { items: ShopItem[]; changes: ItemChange[]; at: string | null; since: string | null; failed: boolean }
export interface CreatorRow { id: number; type: "User" | "Group"; name: string; games: number; playing: number; visitsDay: number; rev: { low: number; mid: number; high: number }; top: { id: number; name: string; icon: string | null } }
export interface CreatorPage { rows: CreatorRow[]; total: number; nextOffset: number | null }
/** La scheda di un creator. `place` è il posto per giocatori fra i creator `of`, `waiting` i giochi trovati ma non ancora letti, `checking` vero finché l'elenco dei suoi giochi su Roblox è da rileggere. */
export interface CreatorProfile extends CreatorKey { name: string; place: number; of: number; waiting: number; checking: boolean; games: ExplorerRow[] }
export interface ActivityRow { at: string; id: number; game: string; kind: "update" | "breakout" | "rename" | "new" | "price" | "gone"; item: string | null; from: number | string | null; to: number | string | null }
export interface MapGame { id: number; name: string; icon: string | null; genre: string | null; playing: number; visitsDay: number; rev: number; delta: number | null }
/** Un genere visto da chi deve decidere cosa costruire. */
export interface GenreRow { name: string; games: number; active: number; hits: number; playing: number; rev: number; topShare: number; newShare: number; newHits: number; passMedian: number | null }
export interface TrendRow { game: ExplorerRow; score: number; provisional: boolean; parts: Parts }
/**
 * Un tema (il sottogenere di Roblox: Tycoon, Tower Defense…). `score` è il voto del tema (themeScores), `growth` la crescita in 24 ore del suo gioco tipico con almeno 1.000 giocatori, in % rispetto al gioco tipico di tutti i temi.
 * `started` sono i giochi usciti negli ultimi 90 giorni che hanno superato 100.000 visite, `hits` quelli tra loro con almeno 1.000 giocatori adesso; `rate` è null sotto i 30 giochi.
 */
export interface ThemeRow { name: string; genre: string; score: number; growth: number | null; games: number; playing: number; started: number; hits: number; rate: number | null; top: { id: number; name: string; icon: string | null }[] }
/** Un tipo di pass nei giochi scelti. `kind` è "all" per tutti i pass insieme. */
export interface PassKindRow extends PriceStats { kind: KindKey | "all"; label: string; top: { id: number; name: string; icon: string | null; pass: string; price: number }[] }
export interface PassPrices {
  /** Giochi con il listino letto, e quanti fra questi vendono almeno un pass. */
  read: number; selling: number; passes: number; named: number;
  shop: { count: number; cheapest: number; dearest: number } | null;
  kinds: PassKindRow[]; genres: { name: string; games: number }[]; themes: { name: string; games: number }[];
}
/** I tipi di pass senza la lista dei prezzi, che nella scheda di un gioco non serve. `share` è la percentuale dei giochi simili che lo vende. */
export interface PassKindUsual { kind: KindKey; label: string; games: number; share: number; low: number; mid: number; high: number }
/** I pass di un gioco accanto a quelli dei giochi simili. */
export interface PassCheck {
  /** Quando abbiamo letto il listino, o null se non è ancora successo. */
  at: string | null;
  /** Con chi si confronta: tema e genere sono null quando il gruppo è più largo. Null se nel catalogo non ci sono abbastanza giochi. */
  group: { theme: string | null; genre: string | null; min: number; games: number; count: number } | null;
  /** `kind` è null quando il nome non lo dice, `usual` quando lo vendono troppo pochi giochi simili. */
  passes: { name: string; price: number; kind: string | null; usual: PassKindUsual | null; where: Where | null }[];
  missing: (PassKindUsual & { example: { id: number; name: string; icon: string | null; pass: string; price: number } })[];
}
/** Un gioco uscito da poco con almeno 1.000 giocatori. `age` e `visits` sono della stessa lettura. */
export interface LaunchHit { id: number; name: string; icon: string | null; genre: string | null; sub: string | null; playing: number; age: number; visits: number; lastSyncAt: string }
/** `rest`: età e visite degli altri giochi della stessa età con almeno 100.000 visite. */
export interface Launches { hits: LaunchHit[]; rest: [age: number, visits: number][] }
/** Un gioco con più di un anno e ancora almeno 100 giocatori. `theme` è la posizione in Lifespan.themes, −1 se manca. */
export interface LifeGame { id: number; name: string; icon: string | null; theme: number; playing: number; createdAt: string; updatedAt: string | null; lastSyncAt: string }
/** `cells`: quanti giochi per ogni combinazione (src/lib/lifespan.ts). `top`: i più giocati di ogni sottogenere, dal primo. */
export interface Lifespan { themes: { name: string; genre: string }[]; cells: LifeCell[]; top: LifeGame[] }
/** Una parola nei nomi: `games` in tutto il catalogo, `started` e `hits` come in ThemeRow. */
export interface NameWord { word: string; games: number; started: number; hits: number }
export interface NameWords { games: number; started: number; hits: number; words: (NameWord & { top: { id: number; name: string; icon: string | null }[] })[] }
/** I giochi con lo stesso nome e con uno simile: i primi per giocatori e quanti sono in tutto. */
export interface NameCheck { same: ExplorerRow[]; sameTotal: number; close: ExplorerRow[]; closeTotal: number; words: NameWord[] }
export interface Trending { rows: TrendRow[]; pool: number; matching: number; themes: ThemeRow[] }
export interface ChartList { id: string; name: string; at: string; total: number; rows: (ExplorerRow & { rank: number })[] }

export interface Overview {
  tiers: Record<Tier, { games: number; ccu: number }>;
  dormant: number; dead: number; games: number; ccu: number; pending: number; visitsDay: number; creators: number;
  lastSyncAt: string | null;
  source: { ok: boolean; message: string; at: string } | null;
  seed: { done: number; total: number } | null; // presente solo durante la prima importazione
  genres: { name: string; games: number; ccu: number; rev: number }[];
  market: { t: number; ccu: number; games: number }[];
}
export interface Home { top: ExplorerRow[]; earning: ExplorerRow[]; rising: ExplorerRow[]; fresh: ExplorerRow[] }

export type LiveMessage =
  | { type: "ticks"; at: number; rows: [id: number, playing: number][] }
  | { type: "breakout"; at: number; id: number; name: string; playing: number; ratio: number };
