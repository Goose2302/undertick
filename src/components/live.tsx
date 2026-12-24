"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowUp, Maximize2, Minimize2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtInt, fmtPct } from "@/lib/format";
import { useLive } from "@/lib/live-store";
import { sound } from "@/lib/sound";
import type { ExplorerPage, ExplorerRow } from "@/lib/types";
import { GameIcon, LoadError } from "./bits";
import { Count } from "./fx";
import { LIVE_SPANS, LiveChart, type LiveSpan } from "./live-chart";
import { useNow, useOverview } from "./providers";

type Move = { key: string; g: ExplorerRow; from: number; to: number; at: number };
const RACE = 12, KEEP = 14;

/** Parete dal vivo: i 100 giochi più giocati, con ogni nuova lettura che arriva da Roblox. */
export function Live() {
  const o = useOverview(), q = useQuery({ queryKey: ["live"], queryFn: () => api<ExplorerPage>("/api/explorer?limit=100"), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const ticks = useLive((s) => s.ticks), now = useNow();
  const wall = useRef<HTMLElement>(null), seen = useRef(new Map<number, number>()), order = useRef("");
  const [moves, setMoves] = useState<Move[]>([]), [full, setFull] = useState(false);
  const [pick, setPick] = useState<number | null>(null), [span, setSpan] = useState<LiveSpan>("now");
  const rows = (q.data?.rows ?? []).map((g) => { const t = ticks[g.id]; return { g, n: t && t.at > Date.parse(g.lastSyncAt ?? "0") ? t.playing : g.playing ?? 0 }; }).sort((a, b) => b.n - a.n);
  useEffect(() => {
    const out: Move[] = [];
    for (const { g, n } of rows) {
      const old = seen.current.get(g.id);
      if (old !== undefined && old !== n) out.push({ key: `${g.id}:${Date.now()}`, g, from: old, to: n, at: Date.now() });
      seen.current.set(g.id, n);
    }
    const top = rows.slice(0, RACE).map((r) => r.g.id).join();
    if (order.current && top !== order.current) sound.play("select"); else if (out.length) sound.play("tick");
    order.current = top;
    if (out.length) setMoves((m) => [...out.sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from)), ...m].slice(0, KEEP));
  }, [q.data, ticks]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const f = () => setFull(document.fullscreenElement !== null); document.addEventListener("fullscreenchange", f); return () => document.removeEventListener("fullscreenchange", f); }, []);
  const toggle = () => { sound.play("open"); if (document.fullscreenElement) void document.exitFullscreen(); else void wall.current?.requestFullscreen?.().catch(() => {}); };
  // Finché arrivano poche letture, la colonna mostra le variazioni più forti del giorno tra gli stessi giochi.
  const day = [...rows].filter((r) => r.g.delta !== null).sort((a, b) => Math.abs(b.g.delta!) - Math.abs(a.g.delta!)).slice(0, Math.max(0, 8 - moves.length));
  const max = rows[0]?.n || 1;
  // Il gioco del grafico resta quello scelto, o il primo trovato: un sorpasso in classifica non lo cambia sotto gli occhi.
  const first = useRef<number | null>(null);
  first.current ??= rows[0]?.g.id ?? null;
  const shown = rows.find((r) => r.g.id === (pick ?? first.current))?.g ?? rows[0]?.g;
  return (
    <main ref={wall} className={`px-4 py-6 lg:px-7 ${full ? "ambient overflow-y-auto bg-ground lg:!px-12 lg:!py-10" : ""}`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="flex items-center gap-2.5 text-soft"><span className="live-dot size-2 rounded-full bg-up" />Live now on Roblox</h1>
          <p className="num mt-1 text-[clamp(38px,7vw,84px)] font-semibold leading-none tracking-tighter">{o.data ? <Count value={o.data.ccu} format={fmtInt} /> : "–"}</p>
          <p className="mt-2 text-soft">players across {o.data ? fmtInt(o.data.games) : "all"} games in the catalog</p></div>
        <button type="button" className="ctl inline-flex items-center gap-2" onClick={toggle}>{full ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}{full ? "Exit full screen" : "Full screen"}</button>
      </div>
      {q.isError ? <div className="mt-5"><LoadError what="The live wall" error={q.error} retry={() => void q.refetch()} /></div> : <>
        {shown && <section className="panel mt-7 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link href={`/games/${shown.id}`} className="flex min-w-0 items-center gap-3 hover:text-accent"><GameIcon g={shown} size={36} /><h2 className="truncate text-[16px] font-semibold">{shown.name}</h2></Link>
            <div className="seg" role="group" aria-label="Period">{LIVE_SPANS.map(([k, l], i) => <button key={k} type="button" aria-pressed={span === k} className="inline-flex items-center gap-1.5" onClick={() => { sound.play("step", i); setSpan(k); }}>{k === "now" && <i className="size-1.5 rounded-full bg-up" aria-hidden="true" />}{l}</button>)}</div>
          </div>
          <LiveChart key={shown.id} id={shown.id} name={shown.name} span={span} />
          <div className="mt-3 flex gap-2 overflow-x-auto" role="group" aria-label="Game in the chart">{rows.slice(0, RACE).map(({ g }) => <button key={g.id} type="button" title={g.name} aria-label={g.name} aria-pressed={g.id === shown.id} onClick={() => { sound.play("click"); setPick(g.id); }} className="shrink-0 rounded-xl border-2 border-transparent p-0.5 transition-colors hover:border-line aria-pressed:border-up"><GameIcon g={g} size={40} /></button>)}</div>
        </section>}
        <div className="mt-5 grid items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
          <section className="panel p-5"><h2 className="text-[16px] font-semibold">Top {RACE}, moving as readings arrive</h2>
            <ol className="mt-4 space-y-2">{rows.slice(0, RACE).map(({ g, n }, i) => (
              <motion.li key={g.id} layout="position" transition={{ type: "spring", stiffness: 260, damping: 30 }}>
                <Link href={`/games/${g.id}`} className="group grid grid-cols-[1.5rem_40px_minmax(0,1fr)] items-center gap-3">
                  <span className="num text-right text-soft">{i + 1}</span><GameIcon g={g} size={40} />
                  <span className="relative block h-10 overflow-hidden rounded-lg bg-raise/60"><motion.span className="absolute inset-y-0 left-0 rounded-lg bg-gradient-to-r from-[#1d4f6e] to-[#3a9fd4] shadow-[0_0_22px_rgb(58_159_212/.35)] transition-[filter] group-hover:brightness-125" initial={{ width: 0 }} animate={{ width: `${Math.max(2, (n / max) * 100)}%` }} transition={{ type: "spring", stiffness: 70, damping: 20 }} />
                    <span className="absolute inset-0 flex items-center justify-between gap-3 px-3 [text-shadow:0_1px_4px_rgb(0_0_0/.75)]"><b className="truncate font-semibold">{g.name}</b><b className="num font-semibold"><Count value={n} format={fmtInt} /></b></span></span>
                </Link></motion.li>))}</ol>
          </section>
          <section className="panel overflow-hidden p-5"><h2 className="text-[16px] font-semibold">Latest moves in the top 100</h2>
            {!moves.length && <p className="mt-2 text-soft">Waiting for the next readings. The biggest games are read about every 5 minutes.</p>}
            <ul className="mt-3"><AnimatePresence initial={false} mode="popLayout">{moves.map((m) => { const up = m.to > m.from; return (
              <motion.li key={m.key} layout initial={{ opacity: 0, x: 40, backgroundColor: up ? "rgba(69,208,147,.22)" : "rgba(255,122,128,.22)" }} animate={{ opacity: 1, x: 0, backgroundColor: "rgba(0,0,0,0)" }} exit={{ opacity: 0 }} transition={{ duration: 0.45, backgroundColor: { duration: 2.2 } }} className="rounded-lg">
                <Link href={`/games/${m.g.id}`} className="flex items-center gap-3 px-1.5 py-2 hover:text-accent"><GameIcon g={m.g} size={30} /><span className="min-w-0 flex-1"><span className="block truncate">{m.g.name}</span><span className="num block text-[13px] text-soft">{fmtInt(m.to)}{now ? `, ${Math.max(0, Math.round((now - m.at) / 1000))}s ago` : ""}</span></span>
                  <span className={`num inline-flex items-center gap-1 whitespace-nowrap font-medium ${up ? "text-up" : "text-down"}`}>{up ? <ArrowUp className="size-3.5" aria-label="up" /> : <ArrowDown className="size-3.5" aria-label="down" />}{fmtInt(Math.abs(m.to - m.from))}<span className="text-[13px] text-soft">{fmtPct((m.to / (m.from || 1) - 1) * 100)}</span></span></Link></motion.li>); })}</AnimatePresence></ul>
            {day.length > 0 && <><h3 className="mt-4 border-t border-line pt-4 font-semibold">Biggest changes</h3><p className="text-[13px] text-soft">Over 24 hours, or since the first reading.</p><ul className="mt-2">{day.map(({ g, n }) => <li key={g.id}><Link href={`/games/${g.id}`} className="flex items-center gap-3 px-1.5 py-2 hover:text-accent"><GameIcon g={g} size={30} /><span className="min-w-0 flex-1"><span className="block truncate">{g.name}</span><span className="num block text-[13px] text-soft">{fmtInt(n)}</span></span><span className={`num font-medium ${g.delta! >= 0 ? "text-up" : "text-down"}`}>{fmtPct(g.delta)}</span></Link></li>)}</ul></>}
          </section>
        </div></>}
    </main>
  );
}
