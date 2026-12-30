"use client";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt, fmtStamp, fmtUsd } from "@/lib/format";
import { marketLine } from "@/lib/market";
import { sound } from "@/lib/sound";
import type { ExplorerRow, Home, Overview } from "@/lib/types";
import { Delta, GameName, LoadError, Playing, Revenue, Spark } from "./bits";
import { Count } from "./fx";
import { useNow, useOverview } from "./providers";

const Plot = dynamic(() => import("./plot").then((m) => m.Plot), { ssr: false, loading: () => <div className="h-[296px]" /> });

export function Dashboard() {
  const o = useOverview();
  const lists = useQuery({ queryKey: ["home"], queryFn: () => api<Home>("/api/home"), refetchInterval: o.data?.seed ? 5000 : 60_000 });
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">Overview</h1>
      {o.isError ? <LoadError what="The overview" error={o.error} retry={() => void o.refetch()} /> : <>
        <Totals o={o.data} />
        <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><Market o={o.data} /><Genres o={o.data} /></div>
      </>}
      {lists.isError ? <LoadError what="The lists" error={lists.error} retry={() => void lists.refetch()} /> : (
        <div className="grid gap-5 xl:grid-cols-2">
          <List title="Most played now" href="/games" rows={lists.data?.top} col="playing" empty="Data collection has just started." />
          <List title="Highest estimated revenue" href="/games?sort=revenue" rows={lists.data?.earning} col="revenue" empty="Data collection has just started." />
          <List title="Rising, 1,000+ players" href="/games?tier=big&sort=delta" rows={lists.data?.rising} col="delta" empty="This needs two readings an hour apart. Keep Undertick open and check back soon." />
          <List title="Released in the last 30 days" href="/games?age=new" rows={lists.data?.fresh} col="playing" empty="No recent releases in the catalog." />
        </div>
      )}
    </main>
  );
}

function Totals({ o }: { o?: Overview }) {
  const played = o ? o.tiers.low.games + o.tiers.mid.games + o.tiers.high.games : null;
  const cells: [string, number | null, (v: number) => string, string, string][] = [
    ["Players online", o ? o.ccu : null, fmtInt, "sum of the last reading", "/games"],
    ["Games in the catalog", o ? o.games : null, fmtInt, o ? `by ${fmtInt(o.creators)} creators` : "", "/games"],
    ["With players now", played, fmtInt, o ? `${fmtInt(o.tiers.zero.games)} are empty` : "", "/games?tier=live"],
    ["Over 1,000 online", o ? o.tiers.mid.games + o.tiers.high.games : null, fmtInt, o ? `${fmtInt(o.tiers.high.games)} over 10,000` : "", "/games?tier=big"],
    ["Visits per day", o ? o.visitsDay : null, fmtCompact, "across the catalog", "/games?sort=vday"],
  ];
  return (
    <section aria-label="Totals" className="panel grid grid-cols-2 overflow-hidden md:grid-cols-5">
      {cells.map(([label, value, format, note, href], i) => (
        <Link key={label} href={href} onClick={() => sound.play("click")} className={`p-4 transition-colors hover:bg-raise xl:px-5 ${i === 0 ? "col-span-2 border-b border-line md:col-span-1 md:border-b-0" : ""} ${i > 0 ? "md:border-l md:border-line" : ""}`}>
          <span className="block text-[13px] text-soft">{label}</span>
          <span className={`num mt-1 block font-semibold tracking-tight ${i === 0 ? "text-[30px] text-accent md:text-[20px] xl:text-[26px]" : "text-[26px]"} leading-tight`}>{value === null ? "–" : <Count value={value} format={format} />}</span>
          <span className="num block text-[13px] text-soft">{note}</span>
        </Link>
      ))}
    </section>
  );
}

function Market({ o }: { o?: Overview }) {
  const m = o?.market ?? [], now = useNow(30_000), last = m.at(-1);
  // Il catalogo parte con letture già fatte: finché non ne arrivano di nuove si dice di quando sono.
  const { fresh } = marketLine(m, now ?? 0);
  const lines = useMemo(() => [{ key: "market", name: "Players", color: "#3a9fd4", data: marketLine(m, 0).data }], [o?.market]); // eslint-disable-line react-hooks/exhaustive-deps
  const vals = m.map((p) => p.ccu);
  return (
    <section className="panel p-5">
      <h2 className="text-[16px] font-semibold">Players in games with over 1,000 online</h2>
      {m.length < 3 ? <p className="grid h-[296px] place-items-center text-center text-soft">The curve starts after three full readings, one every ten minutes.</p> : <>
        <p className="num mt-1 flex flex-wrap gap-x-5 text-[13px] text-soft"><span>{fresh || !last ? "Now" : `Last reading, ${fmtStamp(last.t * 1000)}`} <b className="font-semibold text-ink">{fmtCompact(vals.at(-1))}</b></span><span>High <b className="font-semibold text-ink">{fmtCompact(Math.max(...vals))}</b></span><span>Low <b className="font-semibold text-ink">{fmtCompact(Math.min(...vals))}</b></span></p>
        <Plot lines={lines} height={296} live={fresh} fromZero={false} label={`Player trend, latest value ${fmtInt(vals.at(-1))}`} />
      </>}
    </section>
  );
}

function Genres({ o }: { o?: Overview }) {
  const [by, setBy] = useState<"ccu" | "rev">("ccu");
  const rows = [...(o?.genres ?? [])].sort((a, b) => b[by] - a[by]).slice(0, 9), max = rows[0]?.[by] || 1;
  return (
    <section className="panel p-5">
      <div className="flex items-center justify-between gap-2"><h2 className="text-[16px] font-semibold">Genres</h2>
        <div className="seg">{([["ccu", "Players"], ["rev", "Est. revenue"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={by === k} onClick={() => { sound.play("click"); setBy(k); }}>{l}</button>)}</div></div>
      <ul className="mt-3">
        {rows.map((g) => (
          <li key={g.name}><Link href={`/games?genre=${encodeURIComponent(g.name)}${by === "rev" ? "&sort=revenue" : ""}`} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-md py-1.5 hover:bg-raise" title={`${fmtInt(g.games)} games`}>
            <span className="truncate">{g.name}</span>
            <span className="h-2"><span className="block h-full rounded-r bg-[#3a9fd4] shadow-[0_0_10px_rgb(58_159_212/.45)] transition-[width] duration-700 ease-out" style={{ width: `${Math.max(1, (g[by] / max) * 100)}%` }} /></span>
            <span className="num text-right">{by === "ccu" ? fmtCompact(g.ccu) : fmtUsd(g.rev)}</span>
          </Link></li>
        ))}
      </ul>
    </section>
  );
}

function List({ title, href, rows, col, empty }: { title: string; href: string; rows?: ExplorerRow[]; col: "playing" | "revenue" | "delta"; empty: string }) {
  const trend = col === "revenue" ? "2xl:table-cell" : "sm:table-cell"; // con la stima e l'intervallo i nomi restavano senza posto
  return (
    <section className="panel overflow-hidden">
      <header className="flex items-baseline justify-between gap-3 px-4 pt-4 pb-2"><h2 className="text-[16px] font-semibold">{title}</h2><Link href={href} className="shrink-0 text-[13px] text-soft underline underline-offset-3 hover:text-ink">See all</Link></header>
      {rows && !rows.length ? <p className="px-4 pb-5 text-soft">{empty}</p> : (
        <table className="data">
          <thead><tr><th className="w-8 text-right !pr-0">#</th><th className="text-left">Game</th><th className="text-right">{col === "revenue" ? "Est. revenue per day" : "Players"}</th><th className={`text-right ${col === "revenue" ? "hidden sm:table-cell" : ""}`}>{col === "revenue" ? "Players" : "24h"}</th><th className={`hidden text-left ${trend}`}>Trend</th></tr></thead>
          <tbody>
            {rows?.map((g, i) => (
              <motion.tr key={g.id} layout="position" transition={{ type: "spring", stiffness: 300, damping: 34 }} className="relative">
                <td className="num !pr-0 text-right text-soft">{i + 1}</td><td className="w-full max-w-0"><GameName g={g} /></td>
                <td className="text-right font-semibold">{col === "revenue" ? <Revenue rev={g.rev} /> : <Playing g={g} />}</td>
                <td className={`text-right ${col === "revenue" ? "hidden sm:table-cell" : ""}`}>{col === "revenue" ? <Playing g={g} /> : <Delta v={g.delta} from={g.deltaFrom} />}</td>
                <td className={`hidden ${trend}`}><Spark data={g.spark} /></td>
              </motion.tr>
            )) ?? Array.from({ length: 10 }, (_, i) => <tr key={i}><td colSpan={5}><span className="skeleton block h-9" /></td></tr>)}
          </tbody>
        </table>
      )}
    </section>
  );
}
