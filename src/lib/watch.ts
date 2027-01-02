import { create } from "zustand";
import { fmtAgo, fmtInt, fmtPct } from "./format";
import { sound } from "./sound";

/** Preferiti e avvisi. Restano in questo browser: non serve un account. */
export interface Watched { name: string; base: number | null; at: number }
export interface Alert { key: string; id: number; name: string; text: string; at: number }
export const THRESHOLDS = [10, 25, 50] as const;
const KEY = "undertick:watch", MAX = 200, MIN_PLAYERS = 50;
/** Oltre un'ora l'avviso dice di quando è il numero di partenza: con Undertick chiuso può avere giorni. */
const OLD = 3_600_000;
interface Saved { games: Record<string, Watched>; threshold: number; desktop: boolean; alerts: Alert[] }
interface WatchState extends Saved { ready: boolean; load(): void; toggle(g: { id: number; name: string; playing: number | null }): boolean; patch(p: Partial<Pick<Saved, "threshold" | "desktop" | "alerts">>): void; check(rows: [id: number, playing: number][], at: number): Alert[] }

export const useWatch = create<WatchState>((set, get) => {
  const save = (p: Partial<Saved>) => {
    set(p);
    const { games, threshold, desktop, alerts } = get();
    try { localStorage.setItem(KEY, JSON.stringify({ games, threshold, desktop, alerts })); } catch { /* navigazione privata */ }
  };
  return {
    games: {}, threshold: 25, desktop: false, alerts: [], ready: false,
    load: () => {
      try {
        const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Saved> | null;
        if (s && typeof s.games === "object") set({ games: s.games ?? {}, threshold: THRESHOLDS.find((t) => t === s.threshold) ?? 25, desktop: s.desktop === true, alerts: Array.isArray(s.alerts) ? s.alerts : [] });
      } catch { /* preferiti illeggibili: si riparte da zero */ }
      set({ ready: true });
    },
    toggle: (g) => {
      const games = { ...get().games }, on = !games[g.id];
      if (!on) delete games[g.id];
      else if (Object.keys(games).length >= MAX) return false;
      else games[g.id] = { name: g.name, base: g.playing, at: Date.now() };
      sound.play(on ? "star" : "click");
      save({ games });
      return on;
    },
    patch: save,
    /** Un avviso parte quando i giocatori si allontanano della soglia dall'ultimo riferimento, che poi si sposta lì. */
    check: (rows, at) => {
      const s = get(), games = { ...s.games }, out: Alert[] = [];
      let touched = false;
      for (const [id, playing] of rows) {
        const w = games[id];
        if (!w) continue;
        if (w.base === null) { games[id] = { ...w, base: playing, at }; touched = true; continue; }
        if (Math.max(w.base, playing) < MIN_PLAYERS) continue;
        const change = w.base === 0 ? 100 : (playing / w.base - 1) * 100;
        if (Math.abs(change) < s.threshold) continue;
        out.push({ key: `${id}:${at}`, id, name: w.name, at, text: `${fmtPct(change)} players, from ${fmtInt(w.base)}${at - w.at > OLD ? ` ${fmtAgo(new Date(w.at).toISOString(), at)}` : ""} to ${fmtInt(playing)}` });
        games[id] = { ...w, base: playing, at }; touched = true;
      }
      if (touched) save({ games, alerts: [...out, ...s.alerts].slice(0, 50) });
      return out;
    },
  };
});
