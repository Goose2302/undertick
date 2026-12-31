"use client";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Trophy, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtCompact, fmtInt, fmtPct, fmtUsd } from "@/lib/format";
import { hasGaps } from "@/lib/gaps";
import { playersBefore } from "@/lib/past";
import { sound } from "@/lib/sound";
import { TIMEFRAMES, type ExplorerRow, type Series, type Timeframe } from "@/lib/types";
import { GameIcon, LoadError } from "./bits";
import { Tilt } from "./fx";
import { COLORS, GamePicker, PastSources } from "./game";

const Plot = dynamic(() => import("./plot").then((m) => m.Plot), { ssr: false, loading: () => <div className="h-[320px]" /> });
const age = (iso: string | null) => (iso ? (Date.now() - Date.parse(iso)) / 86_400_000 : null);
/** L'ultimo valore dice se vince il numero più alto, il più basso o nessuno. */
const METRICS: [string, (g: ExplorerRow) => number | null, (g: ExplorerRow) => string, "high" | "low" | "none"][] = [
  ["Players now", (g) => g.playing, (g) => fmtInt(g.playing), "high"], ["Highest peak", (g) => g.peak, (g) => `${fmtInt(g.peak)}${g.record?.atLeast ? "+" : ""}`, "high"], ["24h change", (g) => g.delta, (g) => fmtPct(g.delta), "high"], ["Est. revenue per day", (g) => g.rev?.mid ?? null, (g) => fmtUsd(g.rev?.mid), "high"], ["Est. all earned", (g) => g.earned?.mid ?? null, (g) => fmtUsd(g.earned?.mid), "high"], ["Visits per day", (g) => g.visitsDay, (g) => fmtCompact(g.visitsDay), "high"],
  ["Total visits", (g) => g.visits, (g) => fmtCompact(g.visits), "high"], ["Likes", (g) => g.like, (g) => (g.like === null ? "–" : `${g.like.toFixed(1)}%`), "high"], ["Favorites", (g) => g.favorites, (g) => fmtCompact(g.favorites), "high"], ["Est. revenue per 1,000 visits", (g) => (g.rev && g.visitsDay ? (g.rev.mid / g.visitsDay) * 1000 : null), (g) => (g.rev && g.visitsDay ? `$${((g.rev.mid / g.visitsDay) * 1000).toFixed(2)}` : "–"), "high"],
  ["Median pass price", (g) => g.passMedian, (g) => (g.passMedian === null ? "–" : `${fmtInt(g.passMedian)} R$`), "none"], ["Last update", (g) => age(g.updatedAt), (g) => `${fmtAge(g.updatedAt)} ago`, "low"], ["Age", (g) => age(g.createdAt), (g) => fmtAge(g.createdAt), "none"],
];

/** Una barra ha senso solo dove più lunga vuol dire di più: non per variazioni con segno o date. */
const NO_BAR = new Set(["24h change", "Last update", "Age"]);

export function Compare() {
  const ids = [...new Set((useSearchParams().get("ids") ?? "").split(",").filter((x) => /^\d{1,15}$/.test(x)).map(Number))].slice(0, 4), key = ids.join(",");
  const [tf, setTf] = useState<Timeframe>("24h");
  const go = (next: number[]) => window.history.replaceState(null, "", next.length ? `/compare?ids=${next.join(",")}` : "/compare");
  const q = useQuery({ queryKey: ["rows", "compare", key], enabled: ids.length > 0, placeholderData: keepPreviousData, refetchInterval: 60_000, queryFn: () => api<{ rows: ExplorerRow[] }>(`/api/rows?ids=${key}`) });
  const games = ids.flatMap((id) => q.data?.rows.find((r) => r.id === id) ?? []);
  const unknown = ids.length > 0 && q.isSuccess && !q.isPlaceholderData && !games.length, start = !ids.length || unknown; // un indirizzo con giochi che non abbiamo
  const top = useQuery({ queryKey: ["home"], queryFn: () => api<{ top: ExplorerRow[] }>("/api/home"), enabled: start });
  const hist = useQueries({ queries: ids.map((id) => ({ queryKey: ["series", id, tf], queryFn: () => api<Series>(`/api/games/${id}/series?tf=${tf}`), refetchInterval: 60_000, placeholderData: keepPreviousData })) });
  const stamp = hist.map((h) => h.dataUpdatedAt).join() + key;
  const lines = useMemo(() => ids.map((id, i) => {
    const h = hist[i]?.data, data = (h?.points ?? []).map((p) => [p.t * 1000, Math.round(p.avg)] as [number, number]);
    return { key: String(id), name: h?.name ?? String(id), color: COLORS[i]!, data, before: h && playersBefore(h.pastPlayers, data[0]), bucketSec: h?.bucketSec };
  }), [stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = <GamePicker up={false} label={start ? "Add a game to compare" : undefined} exclude={ids} onPick={(g) => { sound.play("star"); go(unknown ? [g.id] : [...ids, g.id]); }} />;
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div className="relative z-10 flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[24px] font-semibold tracking-tight">Compare</h1><p className="mt-1 text-soft">Up to four games side by side. The page address keeps your choice, so you can share it.</p></div>{(start || ids.length < 4) && pick}</div>
      {start ? <section className="panel p-6"><h2 className="text-[17px] font-semibold">{unknown ? "These games are not in the catalog" : "Start with a match-up"}</h2><p className="mt-1 text-soft">Search a game above, or open one of these.</p>
        <div className="mt-4 flex flex-wrap gap-3">{[[0, 1], [2, 3], [4, 5]].map(([a, b]) => { const x = top.data?.top[a!], y = top.data?.top[b!]; return x && y ? <button key={a} type="button" className="ctl flex min-w-0 max-w-full items-center gap-3 !py-2.5 max-sm:gap-2 max-sm:text-[13px]" onClick={() => { sound.play("open"); go([x.id, y.id]); }}><GameIcon g={x} size={32} /><span className="line-clamp-2 min-w-0 max-w-32 text-left leading-tight wrap-break-word">{x.name}</span><span className="text-soft">and</span><GameIcon g={y} size={32} /><span className="line-clamp-2 min-w-0 max-w-32 text-left leading-tight wrap-break-word">{y.name}</span></button> : null; })}</div></section>
        : q.isError ? <LoadError what="The comparison" error={q.error} retry={() => void q.refetch()} /> : <>
        <div className="panel overflow-x-auto p-5"><div className="grid gap-x-3 sm:gap-x-5" style={{ minWidth: 100 + games.length * 110, gridTemplateColumns: `clamp(92px, 24vw, 170px) repeat(${Math.max(games.length, 1)}, minmax(0, 1fr))` }}>
          <span className="max-sm:sticky max-sm:-left-5 max-sm:z-10 max-sm:-ml-5 max-sm:bg-panel max-sm:pl-5" />{games.map((g, i) => <motion.div key={g.id} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="relative pb-4"><Tilt><GameIcon g={g} size={68} /></Tilt><Link href={`/games/${g.id}`} className="mt-1 line-clamp-2 font-semibold leading-snug wrap-break-word hover:text-accent">{g.name}</Link><span className="flex items-center gap-2 text-[13px] text-soft"><i className="h-[3px] w-4 rounded" style={{ background: COLORS[ids.indexOf(g.id)] }} /><span className="truncate">{g.creator}</span></span>
            <button type="button" aria-label={`Remove ${g.name}`} onClick={() => { sound.play("click"); go(ids.filter((x) => x !== g.id)); }} className="absolute right-0 top-0 p-1.5 text-soft hover:text-ink"><X className="size-4" /></button></motion.div>)}
          {METRICS.map(([label, get, fmt, win], row) => {
            const vs = games.map(get), known = vs.filter((v): v is number => v !== null), max = Math.max(...known.map(Math.abs), 1e-9), top = win === "none" || known.length < 2 ? null : win === "high" ? Math.max(...known) : Math.min(...known);
            // Vince chi si legge migliore: due "1d ago" sono pari anche se li separa qualche ora.
            const shown = games.map(fmt), best = top === null ? null : shown[vs.indexOf(top)]!, tied = shown.every((x, i) => vs[i] === null || x === best);
            return [<span key={label} className="flex items-center max-sm:sticky max-sm:-left-5 max-sm:z-10 max-sm:-ml-5 max-sm:bg-panel max-sm:pl-5 border-t border-line py-3 text-soft">{label}</span>, ...games.map((g, i) => <span key={label + g.id} className="border-t border-line py-3"><span className="num flex items-center gap-2 text-[14px] font-semibold sm:text-[16px]">{fmt(g)}{best !== null && !tied && vs[i] !== null && shown[i] === best && <Trophy className="size-3.5 text-warn" aria-label="best" />}</span>
              {!NO_BAR.has(label) && <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded bg-raise"><motion.span className="block h-full rounded" style={{ background: COLORS[ids.indexOf(g.id)] }} initial={{ width: 0 }} animate={{ width: `${vs[i] === null ? 0 : (Math.abs(vs[i]!) / max) * 100}%` }} transition={{ duration: 0.8, delay: 0.1 + row * 0.04, ease: [0.2, 0.8, 0.3, 1] }} /></span>}</span>)];
          })}</div></div>
        <section className="panel p-5"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-[16px] font-semibold">Players over time</h2><div className="seg max-w-full overflow-x-auto" role="group" aria-label="Period">{TIMEFRAMES.map((t, i) => <button key={t} type="button" aria-pressed={tf === t} onClick={() => { sound.play("step", i); setTf(t); }}>{t === "ALL" ? "All" : t}</button>)}</div></div>
          {lines.some((l) => l.data.length > 1 || l.before) ? <Plot lines={lines} height={320} live={tf === "24h"} dayScale={(hist[0]?.data?.bucketSec ?? 0) >= 86_400} label={`Players over ${tf} for ${lines.map((l) => l.name).join(", ")}`} /> : <p className="grid h-[320px] place-items-center text-soft">The curves need at least two readings.</p>}
          {lines.some(hasGaps) && <p className="mt-3 text-[13px] text-soft">A dashed line joins two readings with none in between, for example while Undertick was closed.</p>}
          {lines.some((l) => l.before) && <p className="mt-3 text-[13px] text-soft">Dots joined by a dotted line are single readings made by others before Undertick, diamonds are the highest peaks reported.<PastSources of={hist.flatMap((h) => h.data?.pastPlayers ?? [])} /></p>}</section>
      </>}
    </main>
  );
}
