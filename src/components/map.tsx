"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt, fmtPct, fmtUsd } from "@/lib/format";
import { sound } from "@/lib/sound";
import { treemap } from "@/lib/treemap";
import type { MapGame } from "@/lib/types";
import { GameIcon, LoadError } from "./bits";
import { useOverview } from "./providers";

const BY = [["playing", "Players"], ["revenue", "Est. revenue"], ["visits", "Visits per day"]] as const;
type By = (typeof BY)[number][0];
const VALUE: Record<By, (g: MapGame) => number> = { playing: (g) => g.playing, revenue: (g) => g.rev, visits: (g) => g.visitsDay };
const show = (by: By, g: MapGame) => (by === "revenue" ? fmtUsd(g.rev) : fmtCompact(VALUE[by](g)));
/** Dal grigio neutro al verde o al rosso: pieno a ±25%. Il numero è sempre scritto, il colore non è mai l'unico segno. */
function tone(d: number | null) {
  if (d === null) return "#1d212b";
  const k = Math.min(1, Math.abs(d) / 25), [r, g, b] = d >= 0 ? [24, 122, 82] : [150, 46, 56], mix = (a: number, z: number) => Math.round(a + (z - a) * k);
  return `rgb(${mix(38, r)} ${mix(43, g)} ${mix(55, b)})`;
}

export function GameMap() {
  const [by, setBy] = useState<By>("playing"), [genre, setGenre] = useState(""), [tip, setTip] = useState<{ g: MapGame; x: number; y: number } | null>(null);
  const { data: o } = useOverview(), box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 });
  const q = useQuery({ queryKey: ["map", by, genre], queryFn: () => api<{ games: MapGame[] }>(`/api/map?by=${by}&genre=${encodeURIComponent(genre)}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el); return () => ro.disconnect(); }, []);
  // Il confronto tra metriche tiene i riquadri: chi resta sulla mappa scivola al posto nuovo.
  const games = useMemo(() => [...(q.data?.games ?? [])].sort((a, b) => VALUE[by](b) - VALUE[by](a)).slice(0, size.w < 640 ? 45 : 120), [q.data, by, size.w]);
  const tiles = useMemo(() => treemap(games.map(VALUE[by]), size.w, size.h), [games, by, size]);
  return (
    <main className="px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">Map</h1>
      <p className="mt-1 text-soft">Bigger tiles have more {by === "playing" ? "players" : by === "revenue" ? "estimated revenue" : "visits per day"}. Color shows the change in players over 24 hours, or since the first reading.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <div className="seg" role="group" aria-label="Tile size">{BY.map(([k, l], i) => <button key={k} type="button" aria-pressed={by === k} onClick={() => { sound.play("step", i); setBy(k); }}>{l}</button>)}</div>
        <select aria-label="Genre" className="ctl max-w-52" value={genre} onChange={(e) => { sound.play("open"); setGenre(e.target.value); }}><option value="">All genres</option>{o?.genres.map((g) => <option key={g.name}>{g.name}</option>)}</select>
        <span className="num flex items-center gap-2 text-[13px] text-soft sm:ml-auto">−25%<span aria-hidden="true" className="h-2.5 w-36 rounded" style={{ background: `linear-gradient(to right, ${tone(-25)}, ${tone(0)}, ${tone(25)})` }} />+25%</span>
      </div>
      {q.isError && <div className="mt-4"><LoadError what="The map" error={q.error} retry={() => void q.refetch()} /></div>}
      <div ref={box} className="relative mt-4 h-[max(460px,calc(100dvh-270px))] overflow-hidden rounded-xl" onPointerLeave={() => setTip(null)}>
        {q.isPending && <span className="skeleton block size-full" />}
        {games.map((g, i) => { const t = tiles[i]; if (!t) return null; const w = t.w - 3, h = t.h - 3, icon = Math.min(w, h) * 0.34, big = w > 84 && h > 66; return (
          <Link key={g.id} href={`/games/${g.id}`} className="tile" aria-label={`${g.name}, ${show(by, g)}, ${g.delta === null ? "no change known" : fmtPct(g.delta)}`} onClick={() => sound.play("select")}
            onPointerMove={(e) => { const r = box.current!.getBoundingClientRect(); setTip({ g, x: e.clientX - r.left, y: e.clientY - r.top }); }} style={{ left: t.x + 1.5, top: t.y + 1.5, width: Math.max(0, w), height: Math.max(0, h), backgroundColor: tone(g.delta) }}>
            {big ? <span className="flex size-full flex-col items-center justify-center gap-1 p-1.5 text-center"><GameIcon g={g} size={Math.min(92, icon)} /><b className="w-full truncate font-semibold" style={{ fontSize: Math.min(19, Math.max(11.5, w / 13)) }}>{g.name}</b><span className="num text-white/85" style={{ fontSize: Math.min(15, Math.max(11, w / 16)) }}>{show(by, g)}{h > 96 && g.delta !== null && <span className="block">{fmtPct(g.delta)}</span>}</span></span>
              : <span className="grid size-full place-items-center">{Math.min(w, h) > 20 && <GameIcon g={g} size={Math.min(w, h) * 0.66} />}</span>}
          </Link>); })}
        {q.data && !games.length && <p className="grid size-full place-items-center text-soft">No game has players in this genre right now.</p>}
        {tip && <div className="pointer-events-none absolute z-10 hidden w-60 rounded-xl border border-line bg-raise p-3 shadow-[0_12px_40px_rgb(0_0_0/.6)] sm:block" style={{ left: tip.x > size.w - 270 ? tip.x - 254 : tip.x + 14, top: Math.min(tip.y + 14, size.h - 130) }}>
          <b className="block truncate font-semibold">{tip.g.name}</b><span className="block text-[13px] text-soft">{tip.g.genre ?? "No genre"}</span>
          <dl className="num mt-2 grid grid-cols-[1fr_auto] gap-y-0.5 text-[13px]"><dt className="text-soft">Players</dt><dd>{fmtInt(tip.g.playing)}{tip.g.delta !== null && `, ${fmtPct(tip.g.delta)}`}</dd><dt className="text-soft">Est. revenue per day</dt><dd>{fmtUsd(tip.g.rev)}</dd><dt className="text-soft">Visits per day</dt><dd>{fmtCompact(tip.g.visitsDay)}</dd></dl></div>}
      </div>
    </main>
  );
}
