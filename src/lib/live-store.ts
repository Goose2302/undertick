import { create } from "zustand";
import type { ExplorerRow, LiveMessage } from "./types";
export type Tick = { playing: number; dir: 1 | -1 | 0; at: number };
export type Breakout = Extract<LiveMessage, { type: "breakout" }>;
export interface Toast { key: string; id: number; title: string; text: string; watched: boolean }
interface LiveState {
  status: "connecting" | "open" | "lost"; lastAt: number | null; ticks: Record<number, Tick>; toasts: Toast[];
  apply(m: LiveMessage): void; setStatus(s: LiveState["status"]): void; push(t: Toast): void; dismiss(key: string): void;
}
/** Ogni riga ascolta solo il proprio id: un tick su 50 giochi non ridisegna la tabella. */
export const useLive = create<LiveState>((set) => ({
  status: "connecting", lastAt: null, ticks: {}, toasts: [],
  apply: (m) => set((s) => {
    if (m.type === "breakout") return { lastAt: m.at };
    const ticks = { ...s.ticks };
    for (const [id, playing] of m.rows) {
      const old = ticks[id]?.playing;
      ticks[id] = { playing, at: m.at, dir: old === undefined ? 0 : (Math.sign(playing - old) as Tick["dir"]) };
    }
    return { ticks, lastAt: m.at };
  }),
  setStatus: (status) => set({ status }),
  push: (t) => set((s) => ({ toasts: [t, ...s.toasts.filter((x) => x.key !== t.key)].slice(0, 3) })),
  dismiss: (key) => set((s) => ({ toasts: s.toasts.filter((t) => t.key !== key) })),
}));
/** I giocatori da mostrare: la lettura live vale solo se è più recente di quella della riga. */
export function currentPlayers(g: Pick<ExplorerRow, "id" | "playing" | "lastSyncAt">, tick: Tick | undefined): number | null {
  return tick && (!g.lastSyncAt || tick.at > Date.parse(g.lastSyncAt)) ? tick.playing : g.playing;
}
/** L'ordine per giocatori segue i numeri mostrati anche fra una lettura della lista e l'altra. A parità resta l'ordine di partenza, e chi non è ancora stato letto sta in fondo. */
export function orderByPlayers(rows: readonly ExplorerRow[], ticks: Record<number, Tick>, dir: string): number[] {
  const sign = dir === "asc" ? 1 : -1;
  return rows.map((g) => ({ id: g.id, v: currentPlayers(g, ticks[g.id]) ?? sign * Infinity })).sort((a, b) => (a.v === b.v ? 0 : sign * (a.v - b.v))).map((x) => x.id);
}
