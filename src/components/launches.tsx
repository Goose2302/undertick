"use client";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { memo, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtCompact, fmtInt } from "@/lib/format";
import { AGE_BAND, benchCurve, HIT_PLAYERS, launchAge, LAUNCH_DAYS, MIN_PEERS, paces, standing, stepOf, verdict, VISIT_STEPS, visitsAt } from "@/lib/launch";
import { sound } from "@/lib/sound";
import { FROM_ZERO, STARTED_VISITS } from "@/lib/success";
import type { ExplorerRow, Launches as Data, LaunchHit } from "@/lib/types";
import { GameIcon, LoadError, Playing } from "./bits";
import { Count, StarButton } from "./fx";
import { GamePicker } from "./game";

const LaunchChart = dynamic(() => import("./launch-chart").then((m) => m.LaunchChart), { ssr: false, loading: () => <div className="h-[380px] lg:h-[440px]" /> });
const SHOWN = 20, PERIODS = [[LAUNCH_DAYS, "90 days"], [30, "30 days"], [14, "14 days"]] as const;
const days = (v: number) => { const n = Math.max(1, Math.round(v)); return `${n} ${n === 1 ? "day" : "days"}`; };
const times = (v: number) => `${v >= 9.95 ? fmtInt(v) : v.toFixed(1)}×`;

const go = (next: number | null) => window.history.replaceState(null, "", next ? `/launches?game=${next}` : "/launches");
const check = (id: number) => { sound.play("star"); go(id); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };

export function Launches() {
  const asked = useSearchParams().get("game") ?? "", id = /^\d{1,15}$/.test(asked) ? Number(asked) : null;
  const [own, setOwn] = useState({ day: 14, step: 50 }), [period, setPeriod] = useState<number>(LAUNCH_DAYS), [genre, setGenre] = useState(""), [all, setAll] = useState(false);
  const q = useQuery({ queryKey: ["launches"], queryFn: () => api<Data>("/api/launches"), refetchInterval: 300_000 });
  const one = useQuery({ queryKey: ["rows", "launch", id], enabled: id !== null, queryFn: () => api<{ rows: ExplorerRow[] }>(`/api/rows?ids=${id}`), refetchInterval: 60_000 });
  const game = id === null ? null : one.data?.rows[0] ?? null, gameAge = game && launchAge(game);
  // Un gioco scelto usa i suoi numeri veri. Appena si muove un cursore si torna ai numeri scritti a mano, partendo da lì.
  const picked = game && gameAge !== null ? { day: gameAge, visits: game.visits! } : null, day = picked?.day ?? own.day, visits = picked?.visits ?? visitsAt(own.step), name = picked ? game!.name : "Your game";
  const move = (p: Partial<typeof own>) => { setOwn({ day: Math.max(1, Math.round(day)), step: stepOf(visits), ...p }); if (id !== null) go(null); };
  const hits = q.data?.hits, curve = useMemo(() => benchCurve(hits ?? []), [hits]);
  const young = useMemo(() => (hits ?? []).filter((g) => g.age <= LAUNCH_DAYS), [hits]);
  const s = useMemo(() => (q.data ? standing(q.data.hits, q.data.rest, day, visits, picked ? game!.id : undefined) : null), [q.data, day, visits, picked ? game!.id : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  // Il ritmo di ogni gioco è rispetto agli altri successi della sua età. I nati da pochissimi giorni non hanno abbastanza compagni e vanno in fondo.
  const ranked = useMemo(() => { const pace = paces(young, hits ?? []); return young.map((g, i) => ({ g, pace: pace[i]! })).sort((a, b) => (b.pace ?? -1) - (a.pace ?? -1) || b.g.visits - a.g.visits); }, [young, hits]);
  const genres = useMemo(() => [...young.reduce((m, g) => (g.genre && g.genre !== "All" ? m.set(g.genre, (m.get(g.genre) ?? 0) + 1) : m), new Map<string, number>())].sort((a, b) => b[1] - a[1]), [young]);
  const list = ranked.filter(({ g }) => g.age <= period && (!genre || g.genre === genre)), dots = useMemo(() => (genre ? young.filter((g) => g.genre === genre) : young), [young, genre]);
  const slider = (label: string, value: string, v: number, min: number, max: number, set: (v: number) => void) => (
    <label className="block"><span className="flex items-baseline justify-between gap-3"><span>{label}</span><b className="num text-[18px] font-semibold">{value}</b></span>
      <input type="range" className="range mt-1" min={min} max={max} value={v} aria-valuetext={value} style={{ "--fill": `${(v - min) / (max - min) * 100}%` } as React.CSSProperties} onChange={(e) => { const n = Number(e.target.value); sound.play("step", Math.floor((n - min) / (max - min) * 7.99)); set(n); }} /></label>
  );
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div><h1 className="text-[24px] font-semibold tracking-tight">Launches</h1><p className="mt-1 max-w-2xl text-soft">How new games start: the visits of games in their first {LAUNCH_DAYS} days that have {fmtInt(HIT_PLAYERS)}+ players now, and where a launch of yours would stand.</p></div>
      {q.isError ? <LoadError what="The launches" error={q.error} retry={() => void q.refetch()} /> : q.isPending ? <span className="skeleton block h-[560px] rounded-xl" /> : young.length < MIN_PEERS ? <p className="panel p-6 text-soft">There are not enough new games with {fmtInt(HIT_PLAYERS)}+ players in the catalog yet.</p> : <>
        <section className="panel relative z-10 grid grid-cols-1 lg:grid-cols-[21rem_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col border-b border-line p-5 lg:border-r lg:border-b-0">
            <h2 className="text-[16px] font-semibold">Check a launch</h2>
            <div className="mt-3">{picked ? <div className="flex items-center gap-2.5 rounded-lg bg-raise p-2"><GameIcon g={game!} size={32} /><Link href={`/games/${game!.id}`} className="min-w-0 flex-1 truncate font-medium hover:text-accent">{game!.name}</Link><button type="button" aria-label="Remove the game and use your own numbers" className="p-1.5 text-soft hover:text-ink" onClick={() => { sound.play("click"); move({}); }}><X className="size-4" aria-hidden="true" /></button></div>
              : <GamePicker up={false} label="Find a game, or use the sliders" exclude={[]} onPick={(g) => { sound.play("star"); go(g.id); }} />}</div>
            {id !== null && !picked && !one.isPending && <p role="status" className="mt-2 text-[13px] text-warn">{one.isError ? "This game did not load. Try again in a moment." : !game ? "This game is not in the catalog." : game.createdAt && game.visits !== null ? `${game.name} is ${fmtAge(game.createdAt)} old. This check covers the first ${LAUNCH_DAYS} days.` : `${game.name} has not been read yet.`}</p>}
            <div className="mt-5 space-y-4">{slider("Days since creation", String(Math.max(1, Math.round(day))), Math.max(1, Math.round(day)), 1, LAUNCH_DAYS, (v) => move({ day: v }))}{slider("Total visits so far", fmtCompact(visits), stepOf(visits), 0, VISIT_STEPS, (v) => move({ step: v }))}</div>
            <div className="mt-5 border-t border-line pt-5" aria-live="polite">{s ? <>
              <p className="text-[13px] text-soft">{verdict(visits, s)}</p>
              <p className="num mt-1 text-[44px] leading-none font-semibold tracking-tight text-accent"><Count value={s.ahead} format={(v) => `${Math.floor(v + 1e-9)}%`} /></p>
              <p className="mt-1.5 text-soft">of the {fmtInt(s.n)} hits around this age have fewer visits</p>
              <dl className="mt-4 space-y-2 border-t border-line pt-4 text-[13px]">{([["Typical hit at this age", `${fmtCompact(s.mid)} visits`], ["Middle half of the hits", `${fmtCompact(s.low)} to ${fmtCompact(s.high)}`], ["Average so far", `${fmtCompact(visits / Math.max(1, day))} visits a day`]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-soft">{k}</dt><dd className="num text-right font-semibold">{v}</dd></div>)}</dl>
              <p className="mt-4 text-[13px] text-soft">{s.similar ? <><b className="num font-semibold text-ink">{fmtInt(s.similar.hits)} of {fmtInt(s.similar.games)}</b> games with a similar age and similar visits have {fmtInt(HIT_PLAYERS)}+ players now.</> : visits / 1.5 < STARTED_VISITS ? `Below about ${fmtCompact(STARTED_VISITS * 1.5)} visits our catalog misses too many games to say how many of them become hits.` : "Too few games have a similar age and similar visits to say how many are hits."}</p>
            </> : <p className="text-soft">Fewer than {MIN_PEERS} games this young have {fmtInt(HIT_PLAYERS)}+ players, too few for a fair comparison.{curve[0] && ` It works from day ${curve[0].day}.`}</p>}</div>
          </div>
          <div className="min-w-0 p-5"><h2 className="text-[16px] font-semibold">Visits by age</h2><p className="mt-0.5 text-[13px] text-soft">Each dot is a game with {fmtInt(HIT_PLAYERS)}+ players now{genre && `, ${genre} only`}. The line is the typical one, the band holds the middle half{genre && " of all genres"}. Each step up is ten times more visits.</p><LaunchChart hits={dots} curve={curve} mine={{ day, visits, name }} /></div>
        </section>
        <section className="panel overflow-hidden"><div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-4"><div className="max-w-2xl"><h2 className="text-[16px] font-semibold">Fastest starts</h2><p className="mt-0.5 text-[13px] text-soft">Pace compares total visits with the typical hit of the same age: 2× means twice as many.</p></div>
          <div className="flex flex-wrap gap-3"><div className="seg" role="group" aria-label="Created in the last">{PERIODS.map(([k, l], i) => <button key={k} type="button" aria-pressed={period === k} onClick={() => { sound.play("step", i); setPeriod(k); setAll(false); }}>{l}</button>)}</div>
            <select aria-label="Genre" className="ctl max-w-52" value={genre} onChange={(e) => { sound.play("open"); setGenre(e.target.value); setAll(false); }}><option value="">All genres</option>{genres.map(([g, n]) => <option key={g} value={g}>{g} ({n})</option>)}</select></div></div>
          {list.length ? <table className="data border-t border-line"><thead><tr><th className="hidden w-10 text-left sm:table-cell">#</th><th className="text-left">Game</th><th className="hidden text-right sm:table-cell">Age</th><th className="hidden text-right sm:table-cell">Total visits</th><th className="hidden text-right md:table-cell">Players now</th><th className="text-right">Pace</th><th className="hidden sm:table-cell"><span className="sr-only">Check and watch</span></th></tr></thead>
            <tbody>{list.slice(0, all ? undefined : SHOWN).map(({ g, pace }, i) => <Row key={g.id} g={g} pace={pace} pos={i + 1} />)}</tbody></table> : <p className="border-t border-line p-5 text-soft">No {genre} game this new has {fmtInt(HIT_PLAYERS)}+ players now.</p>}
          {list.length > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" onClick={() => { sound.play("open"); setAll(!all); }}>{all ? "Show fewer" : `Show all ${fmtInt(list.length)} games`}</button>}</section>
        <details className="panel p-5"><summary className="cursor-pointer font-semibold">How to read this</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>Visits, players and dates are real readings from Roblox. Every game counts once, at its age when we last read it. This is a picture of today, not a prediction: many visits do not cause success, they come together with it.</p>
          <p>We call a hit a game with {fmtInt(HIT_PLAYERS)}+ players now. Hits are rare: only about 1 in {FROM_ZERO.oneIn} new games that reach {FROM_ZERO.visits} visits gets there, as measured on {FROM_ZERO.on}. Games that were big and already emptied are not in the dots.</p>
          <p>“Around this age” means from {(10 / AGE_BAND).toFixed(1)} to {(10 * AGE_BAND).toFixed(1)} days for a game of 10 days, and in proportion for the others. Age starts from the creation date on Roblox, the only one Roblox publishes. A game built in private for weeks looks older than its real launch.</p></div></details>
      </>}
    </main>
  );
}

/** In memoria: muovere un cursore non deve ridisegnare la lista. */
const Row = memo(function Row({ g, pace, pos }: { g: LaunchHit; pace: number | null; pos: number }) {
  return (
    <motion.tr layout="position" transition={{ type: "spring", stiffness: 300, damping: 34 }} className="relative"><td className="num hidden text-soft sm:table-cell">{pos}</td>
      <td className="w-full max-w-0"><div className="flex items-center gap-3"><GameIcon g={g} size={40} /><div className="min-w-0"><Link href={`/games/${g.id}`} className="block truncate font-medium after:absolute after:inset-0" onClick={() => sound.play("select")}>{g.name}</Link><span className="block truncate text-[13px] text-soft"><span className="sm:hidden">{days(g.age)}, {fmtCompact(g.visits)} visits</span><span className="hidden sm:inline">{g.sub ?? (g.genre === "All" ? null : g.genre) ?? "No genre"}</span></span></div></div></td>
      <td className="num hidden text-right whitespace-nowrap sm:table-cell">{days(g.age)}</td><td className="num hidden text-right sm:table-cell">{fmtCompact(g.visits)}</td><td className="hidden text-right font-semibold md:table-cell"><Playing g={g} /></td>
      <td className="num text-right font-semibold whitespace-nowrap">{pace === null ? <span className="text-[13px] font-normal text-soft" title={`Fewer than ${MIN_PEERS} hits this young to compare with`}>Too new</span> : times(pace)}</td>
      <td className="hidden sm:table-cell"><span className="relative z-10 flex items-center justify-end gap-2"><button type="button" className="ctl !min-h-8 text-[13px]" aria-label={`Check ${g.name} on the chart`} onClick={() => check(g.id)}>Check</button><StarButton g={g} /></span></td></motion.tr>
  );
});
