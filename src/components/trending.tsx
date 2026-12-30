"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import { FROM_ZERO, MIN_PLAYERS, MIN_THEME_GAMES, PARTS, reasons, STARTED_VISITS, THEME_PARTS, type Parts } from "@/lib/success";
import type { Trending as Data, TrendRow } from "@/lib/types";
import { Delta, GameIcon, LoadError, Playing, Revenue, Spark } from "./bits";
import { StarButton, Tilt } from "./fx";
import { useOverview } from "./providers";
import { Ring } from "./ring";
import { Themes } from "./themes";

const AGES = [["any", "All games"], ["1y", "Last 12 months"], ["30d", "Last 30 days"]] as const;

const why = ({ parts, game }: TrendRow) => { const { good, bad } = reasons(parts, game), s = [...good, ...(bad ? [bad] : [])].join(", ") || "around the average on every point"; return s[0]!.toUpperCase() + s.slice(1); };

function Bars({ parts, labels }: { parts: Parts; labels?: boolean }) {
  return (
    <dl className={labels ? "space-y-1.5" : "flex items-end gap-1.5"}>{PARTS.map(({ key, label, hint }, i) => { const v = parts[key], t = v === null ? "not known yet" : `${Math.round(v)} out of 100`; return labels ? (
      <div key={key} title={hint} className="grid grid-cols-[9rem_1fr_2rem] items-center gap-2 text-[13px]"><dt className="text-soft">{label}</dt>
        <dd aria-hidden="true" className="h-1.5 overflow-hidden rounded bg-raise"><motion.span className="block h-full rounded bg-[#3a9fd4]" initial={{ width: 0 }} animate={{ width: `${v ?? 0}%` }} transition={{ duration: 0.8, delay: 0.15 + i * 0.06, ease: [0.2, 0.8, 0.3, 1] }} /></dd><dd className="num text-right">{v === null ? "–" : Math.round(v)}</dd></div>
    ) : (
      <div key={key} title={`${label}: ${t}`}><dt className="sr-only">{label}</dt><dd className="sr-only">{t}</dd><span aria-hidden="true" className="relative block h-8 w-3 overflow-hidden rounded-sm bg-raise"><span className="absolute inset-x-0 bottom-0 bg-[#3a9fd4]" style={{ height: `${v ?? 0}%` }} /></span></div>
    ); })}</dl>
  );
}

function Podium({ r, pos }: { r: TrendRow; pos: number }) {
  const { game: g } = r;
  return (
    <motion.article initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: pos * 0.08 }} className="panel relative flex min-w-0 flex-col p-5">
      <div className="flex items-start gap-4"><Tilt><GameIcon g={g} size={76} /></Tilt><div className="min-w-0 flex-1"><span className="num text-[13px] text-soft">#{pos + 1}</span><h3 className="line-clamp-2 text-[17px] font-semibold leading-snug wrap-break-word"><Link href={`/games/${g.id}`} className="after:absolute after:inset-0" onClick={() => sound.play("select")}>{g.name}</Link></h3><p className="truncate text-[13px] text-soft">{g.genre ?? "No genre"}, {fmtAge(g.createdAt)} old</p></div><Ring score={r.score} size={72} provisional={r.provisional} /></div>
      <p className="mt-3">{why(r)}.</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1"><span className="font-semibold"><Playing g={g} /> <span className="font-normal text-soft">players</span></span><Delta v={g.delta} from={g.deltaFrom} /><Revenue rev={g.rev} inline /></div>
      <div className="mt-4 border-t border-line pt-4"><Bars parts={r.parts} labels /></div>
    </motion.article>
  );
}

export function Trending() {
  const [genre, setGenre] = useState(""), [theme, setTheme] = useState(""), [age, setAge] = useState<(typeof AGES)[number][0]>("any"), { data: o } = useOverview();
  const q = useQuery({ queryKey: ["trending", genre, theme, age], queryFn: () => api<Data>(`/api/trending?age=${age}&genre=${encodeURIComponent(genre)}&theme=${encodeURIComponent(theme)}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const rows = q.data?.rows ?? [], themes = q.data?.themes ?? [];
  const pick = (name: string) => { setTheme(name); setGenre(""); if (name) document.getElementById("games")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[24px] font-semibold tracking-tight">Trending</h1><p className="mt-1 max-w-2xl text-soft">The themes and games doing best right now, with a success score from 0 to 100 and the reasons behind it.</p></div></div>
      {themes.length > 0 && <Themes themes={themes} picked={theme} pick={pick} />}
      <div id="games" className="flex scroll-mt-20 flex-wrap items-center justify-between gap-3 pt-1"><div className="flex flex-wrap items-center gap-3"><h2 className="text-[18px] font-semibold tracking-tight">Trending games</h2>{theme && <button type="button" className="ctl inline-flex !min-h-8 items-center gap-1.5 text-[13px]" onClick={() => pick("")}>{theme}<X size={14} aria-hidden="true" /><span className="sr-only">Remove filter</span></button>}</div>
        <div className="flex flex-wrap gap-3"><div className="seg" role="group" aria-label="Released">{AGES.map(([k, l], i) => <button key={k} type="button" aria-pressed={age === k} onClick={() => { sound.play("step", i); setAge(k); }}>{l}</button>)}</div>
          <select aria-label="Genre" className="ctl max-w-52" value={genre} onChange={(e) => { sound.play("open"); setGenre(e.target.value); setTheme(""); }}><option value="">All genres</option>{o?.genres.map((g) => <option key={g.name}>{g.name}</option>)}</select></div></div>
      {q.isError ? <LoadError what="The trending list" error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <span key={i} className="skeleton block h-80 rounded-xl" />)}</div> : !rows.length ? <p className="panel p-6 text-soft">No game with {fmtInt(MIN_PLAYERS)}+ players matches these filters.</p> : (
        <div className={`space-y-5 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          <section aria-label="Top three" className="grid grid-cols-1 gap-4 lg:grid-cols-3">{rows.slice(0, 3).map((r, i) => <Podium key={r.game.id} r={r} pos={i} />)}</section>
          {rows.length > 3 && <section className="panel overflow-hidden"><table className="data"><thead><tr><th className="hidden w-10 text-left sm:table-cell">#</th><th className="text-left">Game</th><th className="hidden text-left lg:table-cell" title={PARTS.map((p) => p.label).join(", ")}>Points</th><th className="hidden text-right sm:table-cell">Players</th><th className="hidden text-right md:table-cell">24h</th><th className="hidden xl:table-cell">Trend</th><th className="hidden text-right lg:table-cell">Est. revenue per day</th><th className="text-right">Score</th><th className="hidden sm:table-cell"><span className="sr-only">Watchlist</span></th></tr></thead>
            <tbody>{rows.slice(3).map((r, i) => { const g = r.game; return (
              <motion.tr key={g.id} layout="position" transition={{ type: "spring", stiffness: 300, damping: 34 }} className="relative"><td className="num hidden text-soft sm:table-cell">{i + 4}</td>
                <td className="w-full max-w-0"><div className="flex items-center gap-3"><GameIcon g={g} size={42} /><div className="min-w-0"><Link href={`/games/${g.id}`} className="block font-medium wrap-break-word after:absolute after:inset-0 max-sm:line-clamp-2 sm:truncate" onClick={() => sound.play("select")}>{g.name}</Link><span className="block text-[13px] text-soft">{why(r)}</span></div></div></td>
                <td className="hidden lg:table-cell"><Bars parts={r.parts} /></td><td className="hidden text-right font-semibold sm:table-cell"><Playing g={g} /></td><td className="hidden text-right md:table-cell"><Delta v={g.delta} from={g.deltaFrom} /></td><td className="hidden xl:table-cell"><Spark data={g.spark} /></td><td className="hidden text-right lg:table-cell"><Revenue rev={g.rev} /></td>
                <td className="text-right"><Ring score={r.score} size={44} provisional={r.provisional} /></td><td className="hidden sm:table-cell"><StarButton g={g} /></td></motion.tr>); })}</tbody></table></section>}
        </div>)}
      <details className="panel p-5"><summary className="cursor-pointer font-semibold">How the score works</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>The score is our own estimate, not a number from Roblox, and it does not predict the future. Each game with {fmtInt(MIN_PLAYERS)}+ players is ranked against the {fmtInt((q.data?.pool ?? 1) - 1)} others on five points: 100 is first place, 0 is last.</p>
        <ul className="space-y-1">{PARTS.map((p) => <li key={p.key}><b className="num font-semibold text-ink">{p.weight}%</b> {p.label}. {p.hint}.</li>)}</ul><p>An asterisk means growth is not known yet. The score then uses the other four points and can change a lot after a day of readings. Holidays and big updates also move it.</p><p>A theme is a subgenre assigned by Roblox. Its score ranks it against the other themes: {THEME_PARTS.growth}% growth of its typical big game against all others, {THEME_PARTS.hits}% number of new hits, {THEME_PARTS.rate}% success rate. Themes with fewer than {MIN_THEME_GAMES} games of {fmtInt(MIN_PLAYERS)}+ players are left out.</p><p>The figure for games starting from zero is our estimate from {fmtInt(FROM_ZERO.checked)} new Roblox games picked at random on {FROM_ZERO.on}. The success rate by theme looks only at games in our catalog, and a few of those that passed {fmtInt(STARTED_VISITS)} visits may be missing.</p></div></details>
    </main>
  );
}
