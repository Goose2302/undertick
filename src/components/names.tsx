"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Search } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtCompact, fmtInt } from "@/lib/format";
import { against, MIN_WORD_GAMES, nameVerdict, wordsOf, type Against } from "@/lib/names";
import { sound } from "@/lib/sound";
import { MIN_PLAYERS, STARTED_VISITS } from "@/lib/success";
import type { ExplorerRow, NameCheck, NameWord, NameWords } from "@/lib/types";
import { GameIcon, LoadError, Playing } from "./bits";

const SHOWN = 20, TRY = ["Steal a Brainrot", "Ragdoll Tower", "Grow a Volcano"];
const VIEWS = [["used", "Most used"], ["more", "More hits"], ["fewer", "Fewer hits"]] as const;
type View = (typeof VIEWS)[number][0];
const SAYS: Record<Against, string> = { more: "more often than average", usual: "not clearly different from the average", fewer: "less often than average" };
const TONE: Record<Against, string> = { more: "text-up", usual: "text-soft", fewer: "text-down" }, FILL: Record<Against, string> = { more: "bg-up", usual: "bg-[#3a7fa3]", fewer: "bg-down" };
const VERDICT = { good: "bg-up", warn: "bg-warn", bad: "bg-down" };
const pct = (v: number) => (v > 0 && v < 1 ? "<1%" : `${Math.round(v)}%`), rateOf = (w: { started: number; hits: number }) => (w.started ? w.hits / w.started * 100 : 0);

/** Percentuale di riusciti con la parola. La tacca è quella di tutti i giochi nuovi. */
function RateBar({ w, all, top }: { w: NameWord; all: NameWords; top: number }) {
  const side = against(w, all) ?? "usual", at = (v: number) => `${Math.min(100, v / top * 100)}%`;
  return <span aria-hidden="true" className="relative block h-2 rounded bg-raise"><motion.span className={`absolute inset-y-0 left-0 rounded ${FILL[side]}`} initial={{ width: 0 }} animate={{ width: at(rateOf(w)) }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.3, 1] }} /><span className="absolute -inset-y-1 w-0.5 rounded bg-ink" style={{ left: at(rateOf(all)) }} /></span>;
}

function Matches({ title, rows, total }: { title: string; rows: ExplorerRow[]; total: number }) {
  if (!rows.length) return null;
  return (
    <div><h3 className="text-[13px] text-soft">{title}{total > rows.length && `, the biggest ${rows.length} of ${fmtInt(total)}`}</h3>
      <ul className="mt-1.5">{rows.map((g) => <li key={g.id} className="relative flex min-w-0 items-center gap-3 rounded-lg py-1.5"><GameIcon g={g} size={34} />
        <span className="min-w-0 flex-1"><Link href={`/games/${g.id}`} onClick={() => sound.play("select")} className="block truncate font-medium after:absolute after:inset-0 hover:text-accent">{g.name}</Link><span className="block truncate text-[13px] text-soft">{[g.creator, g.createdAt && `${fmtAge(g.createdAt)} old`].filter(Boolean).join(" · ") || "Not read yet"}</span></span>
        <span className="text-right whitespace-nowrap"><Playing g={g} className="font-semibold" /><span className="block text-[13px] text-soft">players</span></span></li>)}</ul></div>
  );
}

function WordCard({ w, all, top }: { w: NameWord; all: NameWords; top: number }) {
  const side = against(w, all);
  return (
    <li className="min-w-0 bg-panel px-5 py-4"><p className="flex items-baseline justify-between gap-3"><b className="truncate text-[16px] font-semibold">{w.word}</b>{side && <span className="num font-semibold">{pct(rateOf(w))}</span>}</p>
      {side && <div className="mt-2.5"><RateBar w={w} all={all} top={top} /></div>}
      <p className="num mt-2 text-[13px] text-soft">{side ? <>{fmtInt(w.hits)} of {fmtInt(w.started)} new games became hits, <span className={TONE[side]}>{SAYS[side]}</span>.</> : w.games ? `In ${fmtInt(w.games)} ${w.games === 1 ? "game" : "games"}, ${w.started ? `only ${w.started} of them new` : "none of them new"}. Too few to compare.` : "No game in our catalog uses it."}</p></li>
  );
}

function Check({ all, top, name, setName }: { all: NameWords | undefined; top: number; name: string; setName: (v: string) => void }) {
  const [term, setTerm] = useState(name.trim()), box = useRef<HTMLInputElement>(null);
  useEffect(() => { const t = setTimeout(() => setTerm(name.trim()), 280); return () => clearTimeout(t); }, [name]);
  useEffect(() => { window.history.replaceState(null, "", term ? `/names?name=${encodeURIComponent(term)}` : "/names"); }, [term]);
  const q = useQuery({ queryKey: ["name", term], enabled: term !== "", queryFn: () => api<NameCheck>(`/api/names/check?name=${encodeURIComponent(term)}`), placeholderData: keepPreviousData, staleTime: 60_000 });
  const d = term ? q.data : undefined, says = d?.words.length ? nameVerdict({ ...d, biggestSame: d.same[0]?.playing ?? 0, biggestClose: d.close[0]?.playing ?? 0 }, MIN_PLAYERS) : null;
  const first = d && (d.same[0] ?? d.close[0]);
  return (
    <section className="panel overflow-hidden" aria-labelledby="check">
      <div className="grid grid-cols-1 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="min-w-0 border-b border-line p-5 lg:border-r lg:border-b-0"><h2 id="check" className="text-[16px] font-semibold">Check a name</h2>
          <label className="ctl mt-4 flex items-center gap-2.5 focus-within:border-accent"><Search className="size-4 shrink-0 text-soft" aria-hidden="true" /><input ref={box} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-label="Name of your game" placeholder="Name of your game" autoComplete="off" className="h-11 w-full min-w-0 bg-transparent text-[16px] !outline-none placeholder:text-soft" /></label>
          <p className="mt-2 text-[13px] text-soft">Emoji and tags like [UPDATE] do not count.</p>
          <div role="status" className={`mt-5 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
            {says ? <><p className="flex items-start gap-2.5 text-[20px] leading-tight font-semibold tracking-tight"><i className={`mt-2 size-2 shrink-0 rounded-full ${VERDICT[says.tone]}`} aria-hidden="true" />{says.title}</p>
              <p className="mt-2 text-soft">{first ? <>{d.same.length ? "The biggest one" : "The biggest similar one"} is <b className="font-semibold text-ink">{first.name}</b>, with {fmtCompact(first.playing ?? 0)} players now.</> : "Nothing similar either. Our catalog does not hold every game on Roblox, so search the name there too."}</p></>
              : d ? <p className="text-soft">Write at least one word or number.</p> : term && !q.isError ? <span className="skeleton block h-14" /> : null}</div>
        </div>
        <div className={`min-w-0 space-y-4 p-5 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""} ${d && !d.same.length && !d.close.length ? "hidden lg:block" : ""}`}>
          {q.isError && term ? <LoadError what="The check" error={q.error} retry={() => void q.refetch()} /> : !term ? <div className="grid h-full min-h-36 place-content-center justify-items-center gap-3 text-center text-soft"><p>Write the name you have in mind, or try one of these.</p><p className="flex flex-wrap justify-center gap-2">{TRY.map((t) => <button key={t} type="button" className="ctl text-ink" onClick={() => { sound.play("select"); setName(t); }}>{t}</button>)}</p></div>
            : !d ? <span className="skeleton block h-40" /> : d.same.length || d.close.length ? <><Matches title="Same name" rows={d.same} total={d.sameTotal} /><Matches title="Similar name" rows={d.close} total={d.closeTotal} /></>
            : <p className="grid h-full min-h-36 place-items-center text-center text-soft">{d.words.length ? "No game with the same or a similar name." : "There is nothing to compare yet."}</p>}
        </div>
      </div>
      {d && all && d.words.length > 0 && <div className="border-t border-line"><h3 className="px-5 pt-4 pb-3 text-[13px] text-soft">Its words in new games. The mark is the average of all new games, {pct(rateOf(all))}.</h3><ul className={`grid grid-cols-1 gap-px border-t border-line bg-line sm:grid-cols-2 ${d.words.length > 2 ? "lg:grid-cols-3" : ""}`}>{d.words.map((w) => <WordCard key={w.word} w={w} all={all} top={top} />)}</ul></div>}
    </section>
  );
}

export function Names() {
  const asked = useSearchParams().get("name") ?? "", [name, setName] = useState(asked.slice(0, 80)), [view, setView] = useState<View>("used"), [more, setMore] = useState(false);
  const q = useQuery({ queryKey: ["names"], queryFn: () => api<NameWords>("/api/names"), staleTime: 300_000, refetchInterval: 300_000 }), d = q.data;
  const top = useMemo(() => Math.max(1, ...(d?.words ?? []).map(rateOf)), [d]);
  const list = useMemo(() => !d ? [] : view === "used" ? d.words : d.words.filter((w) => against(w, d) === view).sort((a, b) => (view === "more" ? rateOf(b) - rateOf(a) : rateOf(a) - rateOf(b)) || b.started - a.started), [d, view]);
  const pick = (word: string) => { sound.play("select"); setName((now) => (wordsOf(now).some((w) => w.key === wordsOf(word)[0]?.key) ? now : `${now.trim()} ${word}`.trim().slice(0, 80))); document.getElementById("check")?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div><h1 className="text-[24px] font-semibold tracking-tight">Names</h1><p className="mt-1 max-w-2xl text-soft">See if a name is already used before you publish, and which words the new games that made it have in theirs.</p></div>
      <Check all={d} top={top} name={name} setName={setName} />
      {q.isError ? <LoadError what="The list of words" error={q.error} retry={() => void q.refetch()} /> : !d ? <span className="skeleton block h-96 rounded-xl" /> : (
        <section className="panel overflow-hidden" aria-labelledby="words"><div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4"><div className="max-w-2xl"><h2 id="words" className="text-[16px] font-semibold">Words in new games</h2><p className="mt-0.5 text-[13px] text-soft">Of {fmtInt(d.started)} games released in the last 90 days with {fmtCompact(STARTED_VISITS)}+ visits, {fmtInt(d.hits)} have {fmtInt(MIN_PLAYERS)}+ players now: {pct(rateOf(d))}. Choose a word to add it to the name above.</p></div>
          <div className="seg" role="group" aria-label="Which words">{VIEWS.map(([k, l], i) => <button key={k} type="button" aria-pressed={view === k} onClick={() => { sound.play("step", i); setView(k); setMore(false); }}>{l}</button>)}</div></div>
          {list.length ? <table className="data border-t border-line"><thead><tr><th className="text-left">Word</th><th className="text-right">New games</th><th className="hidden text-right sm:table-cell">Hits</th><th className="hidden w-1/3 text-left md:table-cell">The mark is the average</th><th className="text-right">Hit rate</th><th className="hidden text-right sm:table-cell">Biggest new ones</th></tr></thead>
            <tbody>{list.slice(0, more ? undefined : SHOWN).map((w) => { const side = against(w, d) ?? "usual"; return (
              <tr key={w.word} className="relative"><td><button type="button" onClick={() => pick(w.word)} className="min-h-8 text-left font-medium after:absolute after:inset-0 hover:text-accent">{w.word}</button></td><td className="num text-right">{fmtInt(w.started)}</td><td className="num hidden text-right sm:table-cell">{fmtInt(w.hits)}</td>
                <td className="hidden md:table-cell"><RateBar w={w} all={d} top={top} /></td><td className={`num text-right font-semibold ${side === "usual" ? "" : TONE[side]}`} title={`Hits ${SAYS[side]}`}>{pct(rateOf(w))}<span className="sr-only">, {SAYS[side]}</span></td>
                <td className="hidden sm:table-cell"><span className="relative z-10 flex justify-end gap-1.5">{w.top.map((g) => <Link key={g.id} href={`/games/${g.id}`} title={g.name} aria-label={g.name} onClick={() => sound.play("select")}><GameIcon g={g} size={30} /></Link>)}</span></td></tr>); })}</tbody></table> : <p className="border-t border-line p-5 text-soft">{d.words.length ? "No word stands out clearly right now." : `No word is in ${MIN_WORD_GAMES} new games yet. The list fills up as the catalog is read.`}</p>}
          {list.length > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" onClick={() => { sound.play("open"); setMore(!more); }}>{more ? "Show fewer" : `Show all ${fmtInt(list.length)} words`}</button>}</section>)}
      <details className="panel p-5"><summary className="cursor-pointer font-semibold">How to read this</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>Names, visits and players are real readings from Roblox. A word does not make a game succeed: it mostly tells what the game is about, and how many others had the same idea. Games change name too, and we only see the one they have now.</p>
        <p>A hit is a game with {fmtInt(MIN_PLAYERS)}+ players now. Words found in fewer than {MIN_WORD_GAMES} new games are left out, and we color a rate only when the gap from the average is too wide to be chance. Singular and plural count as one word. Words like “the” and “for” are ignored.</p>
        <p>Two names are the same when only emoji, tags, spaces, plurals or articles change. For similar names, rare words weigh more than common ones. The check covers the {d ? `${fmtInt(d.games)} ` : ""}games of our catalog, not all of Roblox, and it says nothing about trademarks.</p></div></details>
    </main>
  );
}
