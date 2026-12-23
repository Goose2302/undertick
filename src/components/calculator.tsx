"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt, fmtUsd } from "@/lib/format";
import { CONVERSION, DEV_SHARE, DEVEX_RATE, visitsFromPlayers } from "@/lib/revenue";
import { sound } from "@/lib/sound";
import type { ExplorerRow } from "@/lib/types";
import { GameName, Playing, Revenue } from "./bits";
import { Count } from "./fx";

const STEPS = 100, players = (s: number) => { const v = 10 ** (1 + (s / STEPS) * 5), m = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; }; // da 10 a 1 milione, passo proporzionale
const PRESETS: [string, number, number, number][] = [["First players", 20, 0.35, 99], ["Growing game", 48, 0.35, 199], ["Front page hit", 76, 0.5, 299]];

export function Calculator() {
  const [p, setP] = useState(48), [conv, setConv] = useState(CONVERSION.mid * 100), [price, setPrice] = useState(199);
  const ccu = players(p), visits = visitsFromPlayers(ccu), sales = visits * (conv / 100), robux = sales * price, usd = robux * DEV_SHARE * DEVEX_RATE;
  const [asked, setAsked] = useState(usd);
  useEffect(() => { const t = setTimeout(() => setAsked(usd), 350); return () => clearTimeout(t); }, [usd]);
  const near = useQuery({ queryKey: ["near", asked.toFixed(1)], queryFn: () => api<{ rows: ExplorerRow[] }>(`/api/near?usd=${Math.max(0.01, asked).toFixed(2)}`), placeholderData: keepPreviousData });
  const slider = (label: string, value: string, hint: string, v: number, min: number, max: number, step: number, set: (v: number) => void) => (
    <label className="block"><span className="flex items-baseline justify-between gap-3"><span>{label}</span><b className="num text-[18px] font-semibold">{value}</b></span>
      <input type="range" className="range mt-1" min={min} max={max} step={step} value={v} aria-valuetext={value} style={{ "--fill": `${((v - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => { const n = Number(e.target.value); sound.play("step", Math.floor(((n - min) / (max - min)) * 7.99)); set(n); }} /><span className="block text-[13px] text-soft">{hint}</span></label>
  );
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div><h1 className="text-[24px] font-semibold tracking-tight">Revenue calculator</h1><p className="mt-1 text-soft">Try your own numbers with the same model we use for every game.</p></div>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section className="panel space-y-6 p-5"><div className="flex flex-wrap gap-2">{PRESETS.map(([l, a, b, c]) => <button key={l} type="button" className="ctl" onClick={() => { sound.play("open"); setP(a); setConv(b); setPrice(c); }}>{l}</button>)}</div>
          {slider("Players online, on average", fmtInt(ccu), `About ${fmtCompact(visits)} visits per day, from the ratio we measured on 4,363 real games.`, p, 0, STEPS, 1, setP)}
          {slider("Visits that end in a purchase", `${conv.toFixed(2)}%`, "Our estimates use 0.35%, with a range from 0.12% to 1%.", conv, 0.05, 2, 0.05, setConv)}
          {slider("Average purchase", `${fmtInt(price)} Robux`, "The median game pass price is a good start.", price, 10, 1500, 5, setPrice)}</section>
        <section className="panel overflow-hidden p-5"><h2 className="text-[16px] font-semibold">What the creator would earn</h2>
          <p className="num mt-4 text-[clamp(40px,6vw,68px)] font-semibold leading-none tracking-tighter text-accent [text-shadow:0_0_40px_rgb(100_206_251/.35)]"><Count value={usd * 30} format={fmtUsd} /></p><p className="mt-2 text-soft">per month</p>
          <dl className="num mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-line">{([["Per day", usd, fmtUsd], ["Per year", usd * 365, fmtUsd], ["Purchases per day", sales, fmtCompact], ["Robux spent per day", robux, fmtCompact]] as const).map(([k, v, f]) => <div key={k} className="bg-panel p-3.5"><dt className="text-[13px] text-soft">{k}</dt><dd className="mt-0.5 text-[20px] font-semibold"><Count value={v} format={(x) => f(x)} /></dd></div>)}</dl>
          <p className="mt-4 text-[13px] text-soft">After the 30% Roblox fee, at the DevEx rate of ${DEVEX_RATE} per Robux. Taxes, ads and team costs are not included.</p></section>
      </div>
      <section className="panel overflow-hidden"><h2 className="px-5 pt-5 pb-2 text-[16px] font-semibold">Real games estimated around this level</h2>
        <table className={`data transition-opacity ${near.isPlaceholderData ? "opacity-60" : ""}`}><thead><tr><th className="text-left">Game</th><th className="text-right">Players</th><th className="hidden text-right md:table-cell">Visits per day</th><th className="text-right">Est. revenue per day</th></tr></thead><tbody>{near.data?.rows.map((g) => <tr key={g.id} className="relative"><td className="w-full max-w-0"><GameName g={g} /></td><td className="text-right font-semibold"><Playing g={g} /></td><td className="num hidden text-right md:table-cell">{fmtCompact(g.visitsDay)}</td><td className="text-right"><Revenue rev={g.rev} /></td></tr>)}</tbody></table></section>
    </main>
  );
}
