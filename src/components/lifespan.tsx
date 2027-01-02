"use client";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtAgo, fmtCompact, fmtInt } from "@/lib/format";
import { AGES, ALIVE, GROWN, lasting, lifeCurve, MIN_BAR, MIN_LIFE, pool, REACHES, shareOf, TENDED_DAYS, tendedBySize, themeLives, type Tally } from "@/lib/lifespan";
import type { Against } from "@/lib/names";
import { sound } from "@/lib/sound";
import type { Lifespan as Data } from "@/lib/types";
import { GameIcon, LoadError, Playing } from "./bits";
import { Count } from "./fx";

const SHOWN = 12, EASE = { duration: 0.5, ease: [0.2, 0.8, 0.3, 1] } as const;
const pct = (v: number) => (v > 0 && v < 1 ? "<1%" : `${Math.round(v)}%`), plus = (v: number) => `${v < 1e6 ? fmtInt(v) : fmtCompact(v)}+`;
const TONE: Record<Against, string> = { more: "text-up", usual: "", fewer: "text-down" }, FILL: Record<Against, string> = { more: "bg-up", usual: "bg-[#3a7fa3]", fewer: "bg-down" };
const SAYS: Record<Against, string> = { more: "Lasts longer than most", usual: "Close to the average", fewer: "Empties faster than most" };
/** Uno scarto grande con pochi giochi non è "vicino alla media": non si può dire. */
const says = (side: Against, v: number, mean: number) => (side === "usual" && Math.abs(v - mean) >= 5 ? "Too few games to be sure of the gap" : SAYS[side]);
const isGrown = (i: number) => (GROWN as readonly number[]).includes(i);

/** Una colonna per età. La tacca è la media di tutti i giochi, quando si guarda un solo sottogenere. */
function Columns({ curve, all, alive }: { curve: Tally[]; all: Tally[] | null; alive: string }) {
  return (
    <ol className="mt-5 grid grid-cols-8 gap-1.5 sm:gap-3" aria-label={`Share of games that still have ${alive} players, by age`}>{curve.map((t, i) => { const enough = t.games >= MIN_BAR, v = shareOf(t); return (
      <li key={AGES[i]!.label} className="min-w-0 text-center" title={enough ? `${AGES[i]!.label}: ${fmtInt(t.alive)} of ${fmtInt(t.games)} games` : `${AGES[i]!.label}: fewer than ${MIN_BAR} games`}>
        <span className="relative block h-56 rounded-md bg-raise/50 lg:h-64" aria-hidden="true">
          {enough && <motion.span className={`absolute inset-x-0 bottom-0 rounded-md ${isGrown(i) ? "bg-accent" : "bg-[#3a7fa3]"}`} initial={{ height: 0 }} animate={{ height: `${v}%` }} transition={{ ...EASE, delay: i * 0.03 }} />}
          {all && all[i]!.games >= MIN_BAR && <span className="absolute -inset-x-0.5 h-0.5 rounded bg-ink" style={{ bottom: `${shareOf(all[i]!)}%` }} />}
        </span>
        <span className={`num mt-2 block text-[14px] font-semibold sm:text-[17px] ${enough ? "" : "text-soft"}`} aria-hidden="true">{enough ? pct(v) : "–"}</span>
        <span className="mt-0.5 block text-[11px] leading-tight whitespace-nowrap sm:text-[13px]" aria-hidden="true">{AGES[i]!.short.split(" ").map((s, k) => <span key={k} className="max-sm:block">{k > 0 && " "}{s}</span>)}</span><span className="num block text-[11px] text-soft sm:text-[12px]" aria-hidden="true">{fmtCompact(t.games)}</span>
        <span className="sr-only">{AGES[i]!.label}: {enough ? `${pct(v)} of ${fmtInt(t.games)} games` : "too few games"}</span></li>); })}</ol>
  );
}

function ShareBar({ v, mark, top, side }: { v: number; mark: number; top: number; side: Against }) {
  const at = (x: number) => `${Math.min(100, x / top * 100)}%`;
  return <span aria-hidden="true" className="relative block h-2 rounded bg-raise"><motion.span className={`absolute inset-y-0 left-0 rounded ${FILL[side]}`} initial={{ width: 0 }} animate={{ width: at(v) }} transition={EASE} /><span className="absolute -inset-y-1 w-0.5 rounded bg-ink" style={{ left: at(mark) }} /></span>;
}

export function Lifespan() {
  const asked = useSearchParams().get("sub") ?? "", [rule, setRule] = useState({ reach: 0, alive: 1 }), [order, setOrder] = useState<"long" | "short">("long"), [more, setMore] = useState(false);
  const q = useQuery({ queryKey: ["lifespan"], queryFn: () => api<Data>("/api/lifespan"), staleTime: 300_000, refetchInterval: 300_000 }), d = q.data;
  const found = d ? d.themes.findIndex((t) => t.name === asked) : -1, theme = found < 0 ? null : found, name = theme === null ? null : asked;
  const go = (sub: string) => window.history.replaceState(null, "", sub ? `/lifespan?sub=${encodeURIComponent(sub)}` : "/lifespan");
  const all = useMemo(() => lifeCurve(d?.cells ?? [], null, rule), [d, rule]), curve = useMemo(() => (theme === null ? all : lifeCurve(d!.cells, theme, rule)), [d, theme, rule, all]);
  const lives = useMemo(() => themeLives(d?.cells ?? [], d?.themes.length ?? 0, rule), [d, rule]), tended = useMemo(() => tendedBySize(d?.cells ?? [], theme, rule.reach), [d, theme, rule.reach]);
  // La scelta offre solo i sottogeneri confrontabili con la soglia più bassa, più quello aperto da un link.
  const groups = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const t of d ? new Set([...themeLives(d.cells, d.themes.length, { reach: 0, alive: 1 }).map((l) => l.theme), ...(theme === null ? [] : [theme])]) : []) { const { name, genre } = d!.themes[t]!; by.set(genre || "Other", [...(by.get(genre || "Other") ?? []), name]); }
    return [...by].sort(([a], [b]) => a.localeCompare(b)).map(([g, list]) => [g, list.sort()] as const);
  }, [d, theme]);
  const grown = pool(curve, GROWN), mean = pool(all, GROWN), side = theme === null ? null : lasting(grown, mean), enough = grown.games >= MIN_LIFE;
  const list = order === "long" ? lives : [...lives].reverse(), top = Math.max(1, ...lives.map((l) => shareOf(l.grown)));
  const games = (d?.top ?? []).filter((g) => theme === null || g.theme === theme).slice(0, 6), alive = plus(ALIVE[rule.alive]!), reach = plus(REACHES[rule.reach]!);
  const pick = (sub: string) => { sound.play("select"); go(sub); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  const choice = (label: string, values: readonly number[], at: number, set: (i: number) => void) => (
    <div><p className="mb-1.5 text-[13px] text-soft">{label}</p><div className="seg" role="group" aria-label={label}>{values.map((v, i) => <button key={v} type="button" className="num" aria-pressed={at === i} onClick={() => { sound.play("step", i); set(i); }}>{plus(v)}</button>)}</div></div>
  );
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div><h1 className="text-[24px] font-semibold tracking-tight">Lifespan</h1><p className="mt-1 max-w-2xl text-soft">How long games keep their players: of the games that found an audience, how many still have one, and which subgenres last.</p></div>
      {q.isError ? <LoadError what="The lifespan of games" error={q.error} retry={() => void q.refetch()} /> : !d ? <span className="skeleton block h-[480px] rounded-xl" /> : <>
        <section className="panel grid grid-cols-1 lg:grid-cols-[21rem_minmax(0,1fr)]">
          <div className="min-w-0 space-y-4 border-b border-line p-5 lg:border-r lg:border-b-0">
            <label className="block"><span className="mb-1.5 block text-[13px] text-soft">Subgenre</span><select className="ctl w-full" value={name ?? ""} onChange={(e) => { sound.play("open"); go(e.target.value); }}><option value="">All games</option>{groups.map(([g, subs]) => <optgroup key={g} label={g}>{subs.map((s) => <option key={s} value={s}>{s}</option>)}</optgroup>)}</select></label>
            {choice("Games that reached this many visits", REACHES, rule.reach, (i) => { setRule({ ...rule, reach: i }); setMore(false); })}{choice("and still have this many players", ALIVE, rule.alive, (i) => setRule({ ...rule, alive: i }))}
            <div className="border-t border-line pt-5" aria-live="polite">{enough ? <>
              {side && <p className={`text-[13px] ${TONE[side] || "text-soft"}`}>{says(side, shareOf(grown), shareOf(mean))}</p>}
              <p className="num mt-1 text-[44px] leading-none font-semibold tracking-tight text-accent"><Count value={shareOf(grown)} format={pct} /></p>
              <p className="mt-1.5 text-soft">of the {fmtInt(grown.games)} {name ? <b className="font-semibold text-ink">{name}</b> : null} games that are 1 to 3 years old still have {alive} players.{theme !== null && ` The average of all games is ${pct(shareOf(mean))}.`}</p>
            </> : <p className="text-soft">Only {fmtInt(grown.games)} {name} {grown.games === 1 ? "game" : "games"} aged 1 to 3 years reached {reach} visits. It takes {MIN_LIFE} for a fair share.</p>}</div>
          </div>
          <div className="min-w-0 p-5"><h2 className="text-[16px] font-semibold">Still with {alive} players, by age</h2><p className="mt-0.5 text-[13px] text-soft">Games with {reach} visits. Under each age, how many we counted.{theme !== null && " The white mark is the average of all games."}</p><Columns curve={curve} all={theme === null ? null : all} alive={alive} /></div>
        </section>
        <section className="panel overflow-hidden" aria-labelledby="lasting"><div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4"><div className="max-w-2xl"><h2 id="lasting" className="text-[16px] font-semibold">Which subgenres last</h2><p className="mt-0.5 text-[13px] text-soft">Games 1 to 3 years old with {reach} visits that still have {alive} players. The average is {pct(shareOf(mean))}. A color means the gap is too wide to be chance.</p></div>
          <div className="seg" role="group" aria-label="Order">{([["long", "Last longest"], ["short", "Empty fastest"]] as const).map(([k, l], i) => <button key={k} type="button" aria-pressed={order === k} onClick={() => { sound.play("step", i); setOrder(k); setMore(false); }}>{l}</button>)}</div></div>
          {list.length ? <table className="data border-t border-line"><thead><tr><th className="text-left">Subgenre</th><th className="hidden text-right sm:table-cell">Games</th><th className="hidden text-right md:table-cell" title="The same share for games 1 to 3 months old">At 1–3 months</th><th className="hidden w-1/3 text-left md:table-cell">The mark is the average</th><th className="text-right">At 1–3 years</th></tr></thead>
            <tbody>{list.slice(0, more ? undefined : SHOWN).map((l) => { const t = d.themes[l.theme]!, v = shareOf(l.grown); return (
              <tr key={t.name} className={`relative ${l.theme === theme ? "bg-raise/60" : ""}`}><td className="max-sm:w-full max-sm:max-w-0"><button type="button" onClick={() => pick(t.name)} className="block min-h-8 max-w-full truncate text-left font-medium after:absolute after:inset-0 hover:text-accent">{t.name}</button><span className="num block text-[13px] text-soft sm:hidden">{fmtInt(l.grown.games)} games</span></td><td className="num hidden text-right sm:table-cell">{fmtInt(l.grown.games)}</td>
                <td className="num hidden text-right text-soft md:table-cell">{l.young.games >= MIN_BAR ? pct(shareOf(l.young)) : <span title={`Fewer than ${MIN_BAR} games this young`}>–</span>}</td><td className="hidden md:table-cell"><ShareBar v={v} mark={shareOf(mean)} top={top} side={l.side} /></td>
                <td className={`num text-right font-semibold ${TONE[l.side]}`} title={says(l.side, v, shareOf(mean))}>{pct(v)}<span className="sr-only">, {says(l.side, v, shareOf(mean))}</span></td></tr>); })}</tbody></table> : <p className="border-t border-line p-5 text-soft">No subgenre has {MIN_LIFE} games this old yet. The list fills up as the catalog is read.</p>}
          {list.length > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" onClick={() => { sound.play("open"); setMore(!more); }}>{more ? "Show fewer" : `Show all ${fmtInt(list.length)} subgenres`}</button>}</section>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="panel min-w-0 p-5" aria-labelledby="going"><h2 id="going" className="text-[16px] font-semibold">Still going after a year</h2><p className="mt-0.5 text-[13px] text-soft">The biggest {name ? `${name} ` : ""}games older than a year.</p>
            {games.length ? <ul className="mt-3">{games.map((g) => <li key={g.id} className="relative flex min-w-0 items-center gap-3 rounded-lg py-1.5"><GameIcon g={g} size={36} /><span className="min-w-0 flex-1"><Link href={`/games/${g.id}`} onClick={() => sound.play("select")} className="block truncate font-medium after:absolute after:inset-0 hover:text-accent">{g.name}</Link><span className="block truncate text-[13px] text-soft">{fmtAge(g.createdAt)} old{g.updatedAt && `, updated ${fmtAgo(g.updatedAt)}`}</span></span>
              <span className="text-right whitespace-nowrap"><Playing g={g} className="font-semibold" /><span className="block text-[13px] text-soft">players</span></span></li>)}</ul> : <p className="mt-4 text-soft">None of them has {ALIVE[1]}+ players now.</p>}</section>
          <section className="panel min-w-0 p-5" aria-labelledby="tended"><h2 id="tended" className="text-[16px] font-semibold">Are they still updated?</h2><p className="mt-0.5 text-[13px] text-soft">{name ?? "All"} games older than a year with {reach} visits: how many were updated in the last {TENDED_DAYS} days.</p>
            <dl className="mt-4 space-y-4">{["Under 10 players", "10 to 99 players", "100 to 999 players", "1,000+ players"].map((label, i) => { const t = tended[i]!, ok = t.games >= MIN_BAR, v = shareOf(t); return <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3"><dt>{label} <span className="num text-[13px] text-soft">{fmtInt(t.games)} {t.games === 1 ? "game" : "games"}</span></dt><dd className="contents"><span className="num font-semibold">{ok ? pct(v) : <span className="text-[13px] font-normal text-soft">Too few</span>}</span>
              <span aria-hidden="true" className="col-span-2 mt-1.5 block h-2 rounded bg-raise">{ok && <motion.span className="block h-2 rounded bg-accent" initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={EASE} />}</span></dd></div>; })}</dl>
            <p className="mt-4 text-[13px] text-soft">This does not prove that updates keep a game alive. It also works the other way: a full game is worth updating.</p></section>
        </div>
        <details className="panel p-5"><summary className="cursor-pointer font-semibold">How to read this</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>Visits, players and dates are real readings from Roblox. Players are the average of the last day we read, so the time of day matters less. We only count games with many visits, because a game that never had players cannot lose them.</p>
          <p>This is a picture of today. Games that are two months old and games that are two years old are different games, not the same ones followed over time. A young game with this many visits also grew very fast, which makes the first columns look better. An old one may have collected its visits slowly.</p>
          <p>Age starts from the creation date on Roblox, which can be earlier than the real launch. We show a share only with at least {MIN_BAR} games, and {MIN_LIFE} for the comparison between subgenres. The catalog does not hold every game, and it finds full games more easily than empty ones, so the real shares are probably lower.</p></div></details>
      </>}
    </main>
  );
}
