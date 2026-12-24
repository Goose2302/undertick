"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import { MIN_PLAYERS, PARTS, reasons, type Parts } from "@/lib/success";
import type { Trending as Data, TrendRow } from "@/lib/types";
import { Delta, GameIcon, LoadError, Playing, Revenue, Spark } from "./bits";
import { Count, StarButton, Tilt } from "./fx";
import { useOverview } from "./providers";

const AGES = [["any", "All games"], ["1y", "Last 12 months"], ["30d", "Last 30 days"]] as const;

/** Anello del voto. Il numero è sempre scritto: il colore non dice niente da solo. */
function Ring({ score, size, provisional }: { score: number; size: number; provisional: boolean }) {
  const w = size > 60 ? 7 : 4, r = (size - w) / 2, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} title={`Success score ${score} out of 100${provisional ? ". Provisional: growth is not known yet" : ""}`}>
      <svg width={size} height={size} className="absolute inset-0 -rotate-90" aria-hidden="true"><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-raise)" strokeWidth={w} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-accent)" strokeWidth={w} strokeLinecap="round" strokeDasharray={c} strokeOpacity={provisional ? 0.45 : 1} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1, ease: [0.2, 0.8, 0.3, 1] }} /></svg>
      <b className="num font-semibold tracking-tight" style={{ fontSize: size * 0.34 }}><Count value={score} format={(v) => String(Math.round(v))} />{provisional && <span aria-hidden="true" className="text-soft">*</span>}</b>
    </span>
  );
}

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
      <div className="flex items-start gap-4"><Tilt><GameIcon g={g} size={76} /></Tilt><div className="min-w-0 flex-1"><span className="num text-[13px] text-soft">#{pos + 1}</span><h2 className="truncate text-[17px] font-semibold"><Link href={`/games/${g.id}`} className="after:absolute after:inset-0" onClick={() => sound.play("select")}>{g.name}</Link></h2><p className="truncate text-[13px] text-soft">{g.genre ?? "No genre"}, {fmtAge(g.createdAt)} old</p></div><Ring score={r.score} size={72} provisional={r.provisional} /></div>
      <p className="mt-3">{why(r)}.</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1"><span className="font-semibold"><Playing g={g} /> <span className="font-normal text-soft">players</span></span><Delta v={g.delta} from={g.deltaFrom} /><Revenue rev={g.rev} inline /></div>
      <div className="mt-4 border-t border-line pt-4"><Bars parts={r.parts} labels /></div>
    </motion.article>
  );
}

export function Trending() {
  const [genre, setGenre] = useState(""), [age, setAge] = useState<(typeof AGES)[number][0]>("any"), { data: o } = useOverview();
  const q = useQuery({ queryKey: ["trending", genre, age], queryFn: () => api<Data>(`/api/trending?age=${age}&genre=${encodeURIComponent(genre)}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const rows = q.data?.rows ?? [], rates = q.data?.hitRates ?? [], max = Math.max(1, ...rates.map((r) => r.rate));
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-[24px] font-semibold tracking-tight">Trending</h1><p className="mt-1 max-w-2xl text-soft">The games doing best right now, with a success score from 0 to 100 and the reasons behind it.</p></div>
        <div className="flex flex-wrap gap-3"><div className="seg" role="group" aria-label="Released">{AGES.map(([k, l], i) => <button key={k} type="button" aria-pressed={age === k} onClick={() => { sound.play("step", i); setAge(k); }}>{l}</button>)}</div>
          <select aria-label="Genre" className="ctl max-w-52" value={genre} onChange={(e) => { sound.play("open"); setGenre(e.target.value); }}><option value="">All genres</option>{o?.genres.map((g) => <option key={g.name}>{g.name}</option>)}</select></div></div>
      {q.isError ? <LoadError what="The trending list" error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <span key={i} className="skeleton block h-80 rounded-xl" />)}</div> : !rows.length ? <p className="panel p-6 text-soft">No game with {fmtInt(MIN_PLAYERS)}+ players matches these filters.</p> : (
        <div className={`space-y-5 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          <section aria-label="Top three" className="grid grid-cols-1 gap-4 lg:grid-cols-3">{rows.slice(0, 3).map((r, i) => <Podium key={r.game.id} r={r} pos={i} />)}</section>
          {rows.length > 3 && <section className="panel overflow-hidden"><table className="data"><thead><tr><th className="hidden w-10 text-left sm:table-cell">#</th><th className="text-left">Game</th><th className="hidden text-left lg:table-cell" title={PARTS.map((p) => p.label).join(", ")}>Points</th><th className="hidden text-right sm:table-cell">Players</th><th className="hidden text-right md:table-cell">24h</th><th className="hidden xl:table-cell">Trend</th><th className="hidden text-right lg:table-cell">Est. revenue per day</th><th className="text-right">Score</th><th className="hidden sm:table-cell"><span className="sr-only">Watchlist</span></th></tr></thead>
            <tbody>{rows.slice(3).map((r, i) => { const g = r.game; return (
              <motion.tr key={g.id} layout="position" transition={{ type: "spring", stiffness: 300, damping: 34 }} className="relative"><td className="num hidden text-soft sm:table-cell">{i + 4}</td>
                <td className="w-full max-w-0"><div className="flex items-center gap-3"><GameIcon g={g} size={42} /><div className="min-w-0"><Link href={`/games/${g.id}`} className="block truncate font-medium after:absolute after:inset-0" onClick={() => sound.play("select")}>{g.name}</Link><span className="block text-[13px] text-soft sm:truncate">{why(r)}</span></div></div></td>
                <td className="hidden lg:table-cell"><Bars parts={r.parts} /></td><td className="hidden text-right font-semibold sm:table-cell"><Playing g={g} /></td><td className="hidden text-right md:table-cell"><Delta v={g.delta} from={g.deltaFrom} /></td><td className="hidden xl:table-cell"><Spark data={g.spark} /></td><td className="hidden text-right lg:table-cell"><Revenue rev={g.rev} /></td>
                <td className="text-right"><Ring score={r.score} size={44} provisional={r.provisional} /></td><td className="hidden sm:table-cell"><StarButton g={g} /></td></motion.tr>); })}</tbody></table></section>}
        </div>)}
      {rates.length > 0 && <section className="panel p-5"><h2 className="text-[16px] font-semibold">Hit rate of new games</h2><p className="mt-0.5 max-w-3xl text-[13px] text-soft">Of the games in our catalog released in the last 90 days, how many have {fmtInt(MIN_PLAYERS)}+ players now. The real rate is lower, because games nobody plays are harder to find and often missing here.</p>
        <ul className="mt-4 grid gap-x-8 gap-y-3 md:grid-cols-2">{rates.map((r, i) => <li key={r.name} className="grid grid-cols-[minmax(0,9.5rem)_1fr_3rem] items-center gap-3"><Link href={`/games?genre=${encodeURIComponent(r.name)}`} className="truncate hover:text-accent">{r.name}</Link>
          <span aria-hidden="true" className="h-2.5 overflow-hidden rounded bg-raise"><motion.span className="block h-full rounded bg-[#3a9fd4]" initial={{ width: 0 }} whileInView={{ width: `${(r.rate / max) * 100}%` }} viewport={{ once: true }} transition={{ duration: 0.7, delay: i * 0.03 }} /></span><b className="num text-right font-semibold" title={`${fmtInt(r.hits)} of ${fmtInt(r.released)} games`}>{r.rate.toFixed(1)}%</b></li>)}</ul></section>}
      <details className="panel p-5"><summary className="cursor-pointer font-semibold">How the score works</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>The score is our own estimate, not a number from Roblox, and it does not predict the future. Each game with {fmtInt(MIN_PLAYERS)}+ players is ranked against the {fmtInt((q.data?.pool ?? 1) - 1)} others on five points: 100 is first place, 0 is last.</p>
        <ul className="space-y-1">{PARTS.map((p) => <li key={p.key}><b className="num font-semibold text-ink">{p.weight}%</b> {p.label}. {p.hint}.</li>)}</ul><p>An asterisk means growth is not known yet. The score then uses the other four points and can change a lot after a day of readings. Holidays and big updates also move it.</p></div></details>
    </main>
  );
}
