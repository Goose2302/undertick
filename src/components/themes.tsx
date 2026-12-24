"use client";
import { motion } from "framer-motion";
import { useState } from "react";
import { fmtCompact, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import { FROM_ZERO, MIN_PLAYERS, MIN_STARTED, STARTED_VISITS } from "@/lib/success";
import type { ThemeRow } from "@/lib/types";
import { Delta, GameIcon } from "./bits";
import { Count } from "./fx";
import { Ring } from "./ring";

const SHOWN = 8;
const pct = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)}%`;
const of = (t: ThemeRow) => `${fmtInt(t.hits)} of ${fmtInt(t.started)} games`;

/** Temi di tendenza con la loro percentuale di successo. Il voto dice cosa va adesso, la percentuale quanti giochi nuovi ce la fanno: sono due cose diverse e restano separate. */
export function Themes({ themes, picked, pick }: { themes: ThemeRow[]; picked: string; pick: (name: string) => void }) {
  const [by, setBy] = useState<"score" | "rate">("score"), [all, setAll] = useState(false);
  const sorted = by === "score" ? themes : [...themes].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)), first = sorted[0], max = Math.max(1, ...themes.map((t) => t.rate ?? 0));
  if (!first) return null;
  const choose = (name: string) => { sound.play("select"); pick(name === picked ? "" : name); };
  return (
    <section className="panel overflow-hidden" aria-labelledby="themes">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4"><div className="max-w-2xl"><h2 id="themes" className="text-[16px] font-semibold">Trending themes</h2><p className="mt-0.5 text-[13px] text-soft">Success rate: of the games released in the last 90 days that passed {fmtInt(STARTED_VISITS)} visits, how many have {fmtInt(MIN_PLAYERS)}+ players now. Starting from zero is much harder: only about 1 in {FROM_ZERO.oneIn} new games that reach {FROM_ZERO.visits} visits gets there.</p></div>
        <div className="seg" role="group" aria-label="Order themes by">{([["score", "Trending now"], ["rate", "Success rate"]] as const).map(([k, l], i) => <button key={k} type="button" aria-pressed={by === k} onClick={() => { sound.play("step", i); setBy(k); }}>{l}</button>)}</div></div>
      <div className="grid grid-cols-1 border-t border-line lg:grid-cols-[19rem_minmax(0,1fr)]">
        <motion.div key={first.name} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex min-w-0 flex-col border-b border-line p-5 lg:border-r lg:border-b-0">
          <p className="text-[13px] text-soft">{by === "score" ? "Most trending theme now" : "Highest success rate"}</p>
          <button type="button" aria-pressed={picked === first.name} onClick={() => choose(first.name)} className="mt-1 text-left hover:text-accent"><span className="text-[22px] leading-tight font-semibold tracking-tight">{first.name}</span></button><p className="text-[13px] text-soft">{first.genre}</p>
          <p className="num mt-5 text-[44px] leading-none font-semibold tracking-tight">{first.rate === null ? "–" : <Count value={first.rate} format={pct} />}</p>
          <p className="mt-1.5 text-soft">{first.rate === null ? `Success rate not known: fewer than ${MIN_STARTED} new games` : `success rate, ${of(first)}`}</p>
          <dl className="mt-5 space-y-2 border-t border-line pt-4 text-[13px]"><div className="flex items-center justify-between"><dt className="text-soft">Theme score</dt><dd className="num font-semibold">{first.score}</dd></div><div className="flex items-center justify-between"><dt className="text-soft">Growth against other games</dt><dd><Delta v={first.growth} /></dd></div>
            <div className="flex items-center justify-between"><dt className="text-soft">New hits, last 90 days</dt><dd className="num font-semibold">{fmtInt(first.hits)}</dd></div>
            <div className="flex items-center justify-between"><dt className="text-soft">Players now</dt><dd className="num font-semibold">{fmtCompact(first.playing)}</dd></div></dl>
          <ul className="mt-4 space-y-2" aria-label="Its best games now">{first.top.map((g) => <li key={g.id} className="flex min-w-0 items-center gap-2.5"><GameIcon g={g} size={30} /><a href={`/games/${g.id}`} className="min-w-0 truncate text-[13px] hover:text-accent">{g.name}</a></li>)}</ul>
        </motion.div>
        <div className="min-w-0"><table className="data"><thead><tr><th className="text-left">Theme</th><th className="hidden text-right sm:table-cell" title={`Games with ${fmtInt(MIN_PLAYERS)}+ players`}>Big games</th><th className="hidden text-right md:table-cell">Players</th><th className="hidden text-right sm:table-cell" title="24 hour growth of its typical game with 1,000+ players, compared with the typical game of all Roblox themes">Growth</th><th className="text-left">Success rate</th><th className="text-right">Score</th></tr></thead>
          <tbody>{sorted.slice(1, all ? undefined : SHOWN).map((t) => (
            <motion.tr key={t.name} layout="position" transition={{ type: "spring", stiffness: 300, damping: 34 }} className={picked === t.name ? "bg-raise" : ""}>
              <td><button type="button" aria-pressed={picked === t.name} onClick={() => choose(t.name)} className="min-h-8 text-left font-medium hover:text-accent">{t.name}</button></td>
              <td className="num hidden text-right sm:table-cell">{t.games}</td><td className="num hidden text-right md:table-cell">{fmtCompact(t.playing)}</td><td className="hidden text-right sm:table-cell"><Delta v={t.growth} /></td>
              <td>{t.rate === null ? <span className="text-[13px] text-soft" title={`Fewer than ${MIN_STARTED} new games`}>Too few games</span> : <span className="grid items-center gap-x-3 sm:grid-cols-[minmax(3rem,7rem)_auto]" title={of(t)}><span aria-hidden="true" className="hidden h-2 overflow-hidden rounded bg-raise sm:block"><span className="block h-full rounded bg-[#3a9fd4]" style={{ width: `${t.rate / max * 100}%` }} /></span><span><b className="num font-semibold">{pct(t.rate)}</b> <span className="num block text-[12px] whitespace-nowrap text-soft xl:inline">{t.hits} of {fmtInt(t.started)}</span></span></span>}</td>
              <td className="text-right"><Ring score={t.score} size={38} label="Theme score" /></td></motion.tr>))}</tbody></table>
          {sorted.length > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" onClick={() => { sound.play("open"); setAll(!all); }}>{all ? "Show fewer" : `Show all ${sorted.length} themes`}</button>}</div>
      </div>
    </section>
  );
}
