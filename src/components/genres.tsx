"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt, fmtUsd } from "@/lib/format";
import { MIN_ACTIVE, openGenres } from "@/lib/market";
import { sound } from "@/lib/sound";
import type { GenreRow } from "@/lib/types";
import { LoadError } from "./bits";

const Bubbles = dynamic(() => import("./bubbles").then((m) => m.Bubbles), { ssr: false, loading: () => <div className="h-[430px]" /> });
type Key = "playing" | "rev" | "active" | "hits" | "perGame" | "topShare" | "newShare" | "newHits" | "passMedian";
const perGame = (g: GenreRow) => (g.active ? g.playing / g.active : 0), val = (g: GenreRow, k: Key) => (k === "perGame" ? perGame(g) : (k === "topShare" || k === "newShare") && g.active < MIN_ACTIVE ? -1 : g[k] ?? -1);
/** "All" è il valore di Roblox per i giochi senza un genere scelto. */
const label = (name: string) => (name === "All" ? "No genre chosen" : name);
const pct = (v: number) => `${v === 0 ? 0 : v.toFixed(v < 10 ? 1 : 0)}%`;
const share = (g: GenreRow, v: number) => (g.active < MIN_ACTIVE ? "–" : pct(v));
const COLS: [Key, string, string, (g: GenreRow) => string, string][] = [
  ["playing", "Players", "Players online now", (g) => fmtCompact(g.playing), ""], ["rev", "Est. revenue per day", "Sum of the estimates", (g) => fmtUsd(g.rev), "hidden sm:table-cell"], ["active", "Active games", "Games with at least 10 players now", (g) => fmtInt(g.active), "hidden md:table-cell"],
  ["perGame", "Players per active game", "Demand for each game competing for it", (g) => fmtInt(g.active ? perGame(g) : null), "hidden sm:table-cell"], ["topShare", "Held by top 3", "Share of players in the three biggest games", (g) => share(g, g.topShare), "hidden lg:table-cell"],
  ["newShare", "In new games", "Share of players in games released in the last 12 months", (g) => share(g, g.newShare), ""], ["newHits", "New hits", "Games from the last 12 months with 1,000+ players now", (g) => fmtInt(g.newHits), "hidden lg:table-cell"], ["passMedian", "Median pass price", "Median of the games with 100+ players", (g) => (g.passMedian === null ? "–" : `${fmtInt(g.passMedian)} R$`), "hidden xl:table-cell"],
];

export function Genres() {
  const [by, setBy] = useState<"genre" | "sub">("genre"), [sort, setSort] = useState<Key>("playing");
  const q = useQuery({ queryKey: ["genres", by], queryFn: () => api<{ rows: GenreRow[] }>(`/api/genres?by=${by}`), placeholderData: keepPreviousData, refetchInterval: 120_000 });
  const rows = useMemo(() => [...(q.data?.rows ?? [])].sort((a, b) => val(b, sort) - val(a, sort)), [q.data, sort]);
  const open = openGenres(rows).slice(0, 3);
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[24px] font-semibold tracking-tight">Genres</h1><p className="mt-1 text-soft">Where the players are, how crowded it is and whether new games get through.</p></div>
        <div className="seg" role="group" aria-label="Detail">{([["genre", "Genres"], ["sub", "Subgenres"]] as const).map(([k, l], i) => <button key={k} type="button" aria-pressed={by === k} onClick={() => { sound.play("step", i); setBy(k); }}>{l}</button>)}</div></div>
      {q.isError ? <LoadError what="The genre analysis" error={q.error} retry={() => void q.refetch()} /> : <>
        {open.length > 0 && <section aria-label="Most open to new games" className="grid gap-4 md:grid-cols-3">{open.map((g) => <div key={g.name} className="panel p-5"><p className="text-[13px] text-soft">Open to new games</p><h2 className="mt-1 truncate text-[18px] font-semibold">{g.name}</h2><p className="num mt-2 text-[30px] font-semibold leading-none tracking-tight text-accent">{pct(g.newShare)}</p><p className="mt-1.5 text-soft">of its {fmtCompact(g.playing)} players are in games released in the last 12 months. {fmtInt(g.newHits)} of those games have 1,000+ players.</p></div>)}</section>}
        <section className="panel p-5"><h2 className="text-[16px] font-semibold">Demand and competition</h2><p className="mt-0.5 text-[13px] text-soft">Right means more active games, up means more players in new games. Bigger bubbles have more players.</p>{rows.length > 0 ? <Bubbles rows={rows} /> : <div className="h-[430px]" />}</section>
        <section className="panel overflow-hidden"><table className="data"><thead><tr><th className="text-left">{by === "genre" ? "Genre" : "Subgenre"}</th>{COLS.map(([k, l, t, , c], i) => <th key={k} title={t} aria-sort={sort === k ? "descending" : "none"} className={`text-right ${c}`}><button type="button" className={`min-h-8 hover:text-ink ${sort === k ? "text-ink" : ""}`} onClick={() => { sound.play("step", i); setSort(k); }}>{l}{sort === k ? " ↓" : ""}</button></th>)}</tr></thead>
          <tbody>{rows.map((g) => <tr key={g.name} className="relative"><td className="w-full max-w-0 truncate font-medium">{by === "genre" ? <Link href={`/games?genre=${encodeURIComponent(g.name)}`} className="after:absolute after:inset-0">{label(g.name)}</Link> : <Link href={`/lifespan?sub=${encodeURIComponent(g.name)}`} title={`How long ${g.name} games last`} className="after:absolute after:inset-0">{g.name}</Link>}</td>{COLS.map(([k, , , f, c]) => <td key={k} className={`num text-right ${c} ${sort === k ? "font-semibold" : ""}`}>{f(g)}</td>)}</tr>)}</tbody></table></section>
        <p className="text-[13px] text-soft">Counts cover the games in our catalog. Active means at least 10 players right now, so numbers change during the day. Shares are not shown with fewer than {MIN_ACTIVE} active games.</p>
      </>}
    </main>
  );
}
