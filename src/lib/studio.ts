/** Il profilo di un creator, ricavato solo dai suoi giochi che abbiamo in catalogo. */
import { HIT_PLAYERS } from "./launch.ts";
import { STARTED_VISITS } from "./success.ts";
import type { ExplorerRow } from "./types.ts";

export type CreatorKey = { type: "User" | "Group"; id: number };
export const keyOf = (c: CreatorKey) => `${c.type}:${c.id}`;
export const creatorHref = (c: CreatorKey) => `/creators/${c.type.toLowerCase()}/${c.id}`;
/** Legge "Group:123". Null se non è un creator. */
export function parseKey(s: string | null | undefined): CreatorKey | null {
  const m = /^(User|Group):(\d{1,15})$/.exec(s ?? "");
  return m && Number(m[2]) > 0 ? { type: m[1] as CreatorKey["type"], id: Number(m[2]) } : null;
}
export const robloxHref = (c: CreatorKey) => (c.type === "Group" ? `https://www.roblox.com/communities/${c.id}` : `https://www.roblox.com/users/${c.id}/profile`);

/** Traguardi di visite: non cambiano con l'ora del giorno e valgono anche per i giochi ormai vuoti. */
export const MILESTONES = [100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000] as const;
export interface Range { low: number; mid: number; high: number }
export interface Studio {
  games: number; playing: number; visits: number; visitsDay: number; rev: Range; earned: Range;
  /** Giochi con almeno 1.000 giocatori adesso, e quelli arrivati a 100.000 visite. */
  hits: number; started: number;
  milestones: { visits: number; games: number }[];
  /** Il gioco con più giocatori e la sua quota in %. Null se adesso non gioca nessuno. */
  top: { game: ExplorerRow; share: number } | null;
  newest: string | null; updated: string | null;
  /** Cosa costruisce, per sottogenere (o genere quando manca), in ordine di visite. */
  themes: { name: string; games: number; visits: number; share: number }[];
}

const latest = (v: (string | null)[]) => v.reduce<string | null>((a, x) => (x && (!a || Date.parse(x) > Date.parse(a)) ? x : a), null);
export function studioStats(games: ExplorerRow[]): Studio {
  const sum = (f: (g: ExplorerRow) => number | null | undefined) => games.reduce((n, g) => n + (f(g) ?? 0), 0);
  const range = (f: (g: ExplorerRow) => Range | null): Range => ({ low: sum((g) => f(g)?.low), mid: sum((g) => f(g)?.mid), high: sum((g) => f(g)?.high) });
  const playing = sum((g) => g.playing), visits = sum((g) => g.visits), first = games.reduce<ExplorerRow | null>((a, g) => ((g.playing ?? 0) > (a?.playing ?? 0) ? g : a), null);
  const by = new Map<string, { games: number; visits: number }>();
  for (const g of games) {
    const name = g.sub ?? (g.genre === "All" ? null : g.genre) ?? "No genre set", t = by.get(name) ?? { games: 0, visits: 0 }; // "All" è il valore di Roblox per chi non ha scelto
    by.set(name, { games: t.games + 1, visits: t.visits + (g.visits ?? 0) });
  }
  const reached = (min: number) => games.filter((g) => (g.visits ?? 0) >= min).length;
  return {
    games: games.length, playing, visits, visitsDay: sum((g) => g.visitsDay), rev: range((g) => g.rev), earned: range((g) => g.earned),
    hits: games.filter((g) => (g.playing ?? 0) >= HIT_PLAYERS).length, started: reached(STARTED_VISITS), milestones: MILESTONES.map((v) => ({ visits: v, games: reached(v) })),
    top: first && { game: first, share: (first.playing! / playing) * 100 }, newest: latest(games.map((g) => g.createdAt)), updated: latest(games.map((g) => g.updatedAt)),
    themes: [...by].map(([name, t]) => ({ name, ...t, share: visits ? (t.visits / visits) * 100 : 0 })).sort((a, b) => b.visits - a.visits || b.games - a.games || a.name.localeCompare(b.name)),
  };
}

/** Quanto il creator dipende dal suo gioco più grande, in parole. */
export function leaning(s: Pick<Studio, "games" | "top">): string {
  if (!s.top) return "nobody is playing right now";
  if (s.games === 1) return "its only game in the catalog";
  return s.top.share >= 80 ? "almost everything rides on one game" : s.top.share >= 50 ? "most players are in one game" : "players are spread over several games";
}
