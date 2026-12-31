"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ExternalLink, Trophy, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { useEnterPick } from "@/lib/enter";
import { fmtAge, fmtCompact, fmtDate, fmtInt, fmtUsd } from "@/lib/format";
import { HIT_PLAYERS } from "@/lib/launch";
import { sound } from "@/lib/sound";
import { creatorHref, keyOf, leaning, parseKey, robloxHref, studioStats, type CreatorKey, type Range, type Studio as Stats } from "@/lib/studio";
import type { CreatorPage, CreatorProfile, ExplorerRow } from "@/lib/types";
import { Delta, GameIcon, LoadError, Playing, Revenue } from "./bits";
import { Backdrop, Count, StarButton, Tilt } from "./fx";
import { COLORS } from "./game";

const StudioChart = dynamic(() => import("./studio-chart").then((m) => m.StudioChart), { ssr: false, loading: () => <div className="h-[340px] lg:h-[400px]" /> });
type Side = { c: CreatorProfile; s: Stats; color: string };
const SHOWN = 15, n = (v: number, one: string, many = `${one}s`) => `${fmtInt(v)} ${v === 1 ? one : many}`;
const between = (r: Range) => (r.high >= 1 ? `${fmtUsd(r.low)}–${fmtUsd(r.high)}` : "");
const pct = (v: number) => (v > 0 && v < 1 ? "<1%" : v < 100 && v > 99 ? "99%" : `${Math.round(v)}%`);

export function Studio({ type, id }: CreatorKey) {
  const me = keyOf({ type, id }), asked = parseKey(useSearchParams().get("vs")), vs = asked && keyOf(asked) !== me ? asked : null;
  const go = (k: CreatorKey | null) => window.history.replaceState(null, "", k ? `${creatorHref({ type, id })}?vs=${keyOf(k)}` : creatorHref({ type, id }));
  const q = useQuery({
    queryKey: ["creator", me, vs && keyOf(vs)], placeholderData: keepPreviousData, queryFn: () => api<{ creators: (CreatorProfile | null)[] }>(`/api/creators/profile?keys=${me}${vs ? `,${keyOf(vs)}` : ""}`),
    // Mentre arrivano i giochi che mancano si guarda più spesso.
    refetchInterval: (x) => (x.state.data?.creators.some((c) => c && (c.checking || c.waiting)) ? 6000 : 60_000),
  });
  const data = q.data?.creators, sides = useMemo(() => (data ?? []).flatMap((c, i): Side[] => (c && (i === 0 || vs) ? [{ c, s: studioStats(c.games), color: COLORS[i]! }] : [])), [data, vs && keyOf(vs)]); // eslint-disable-line react-hooks/exhaustive-deps
  const dots = useMemo(() => sides.map(({ c, color }) => ({ key: keyOf(c), name: c.name, color, games: c.games.filter((g) => g.createdAt && g.visits !== null) })), [sides]);
  if (q.isError && !data) return <main className="p-7"><LoadError what="The creator" error={q.error} retry={() => void q.refetch()} /></main>;
  const a = sides[0];
  if (!a) return <main className="min-h-[70vh] p-7 text-soft" aria-busy={!data}>{data ? "This creator has no games in the catalog anymore." : "Loading the creator"}</main>;
  const b = sides[1], lead = [...a.c.games].sort((x, y) => (y.playing ?? 0) - (x.playing ?? 0) || (y.visits ?? 0) - (x.visits ?? 0))[0]!, missing = vs && !b && !q.isPlaceholderData;
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <header className="relative isolate z-10 flex flex-wrap items-center gap-4">
        <Backdrop src={lead.icon} /><Tilt><GameIcon g={lead} size={84} /></Tilt>
        <div className="min-w-0 flex-1 basis-60"><h1 className="text-[24px] font-semibold leading-tight tracking-tight break-words">{a.c.name}</h1>
          <p className="num mt-1 text-soft">{type === "Group" ? "Group" : "User"}, {n(a.s.games, "game")} in the catalog, #{fmtInt(a.c.place)} of {fmtInt(a.c.of)} creators by players</p>
          <Incoming c={a.c} /></div>
        {!vs && <CreatorPicker exclude={me} onPick={(k) => { sound.play("star"); go(k); }} />}
        <a href={robloxHref({ type, id })} target="_blank" rel="noreferrer" className="ctl inline-flex items-center gap-2">Open on Roblox<ExternalLink className="size-4" aria-hidden="true" /></a>
      </header>
      {missing && <p role="status" className="panel p-4 text-warn">The other creator is not in the catalog. <button type="button" className="underline" onClick={() => { sound.play("click"); go(null); }}>Remove it</button></p>}
      {b ? <Versus sides={[a, b]} remove={() => { sound.play("click"); go(null); }} /> : <Facts {...a} />}
      {/* Con un gioco solo i riquadri ripeterebbero la tabella. */}
      {dots.reduce((t, d) => t + d.games.length, 0) > 1 && <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="panel flex min-w-0 flex-col p-5"><h2 className="text-[16px] font-semibold">Every game by creation date</h2>
          <p className="mt-0.5 text-[13px] text-soft">Higher means more total visits, a bigger dot means more players now. Each step up is a multiple, not a fixed amount.</p>
            {b && <Legend sides={sides} />}<StudioChart sides={dots} /></section>
        <div className="grid grid-cols-1 content-start gap-5 md:grid-cols-2 xl:grid-cols-1"><Milestones sides={sides} /><Themes sides={sides} /></div>
      </div>}
      <Games sides={sides} />
      <p className="text-[13px] text-soft">Everything here adds up the public games we have in the catalog. Games made under another account or group are not included. Revenue and earned totals are our estimates, visits, players and dates come from Roblox. The creation date can be weeks before the real release.</p>
    </main>
  );
}

/** L'elenco vero dei giochi arriva da Roblox qualche secondo dopo l'apertura. */
function Incoming({ c }: { c: CreatorProfile }) {
  const text = c.waiting ? `${n(c.waiting, "more game")} found, waiting for the first reading` : c.checking ? "Checking Roblox for more public games" : null;
  return text && <p role="status" className="num mt-1 flex items-center gap-2 text-[13px] text-soft"><i className="live-dot size-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />{text}</p>;
}

const Legend = ({ sides }: { sides: Side[] }) => <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">{sides.map(({ c, color }) => <span key={keyOf(c)} className="inline-flex min-w-0 max-w-full items-center gap-2"><i className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" /><span className="truncate">{c.name}</span></span>)}</p>;

function Facts({ s }: Side) {
  const cells: [string, ReactNode, ReactNode][] = [
    ["Players now", <Count key="p" value={s.playing} format={fmtInt} />, `${fmtCompact(s.visitsDay)} visits per day`],
    ["Est. revenue per day", <Count key="r" value={s.rev.mid} format={fmtUsd} />, between(s.rev)],
    ["Est. all earned", <Count key="e" value={s.earned.mid} format={fmtUsd} />, between(s.earned)],
    ["Total visits", <Count key="v" value={s.visits} format={fmtCompact} />, "all games, since creation"],
    [`Over ${fmtInt(HIT_PLAYERS)} players now`, n(s.hits, "game"), s.started ? `${fmtInt(s.started)} reached 100k visits` : "none reached 100k visits yet"],
    ["Biggest game's share", s.top ? pct(s.top.share) : "–", leaning(s)],
  ];
  return <dl className="panel grid grid-cols-2 gap-px overflow-hidden !bg-line md:grid-cols-3 xl:grid-cols-6">{cells.map(([k, v, x]) => <div key={k} className="bg-panel p-4"><dt className="text-[13px] text-soft">{k}</dt><dd className="num mt-1 text-[21px] font-semibold leading-tight tracking-tight">{v}</dd><dd className="num mt-0.5 text-[13px] text-soft">{x}</dd></div>)}</dl>;
}

/** L'ultimo valore dice se il numero più alto vince. La quota del gioco più grande non è un merito né un difetto. */
const ROWS: [string, (x: Side) => number, (x: Side) => string, (x: Side) => string, boolean][] = [
  ["Players now", ({ s }) => s.playing, ({ s }) => fmtInt(s.playing), ({ c }) => `#${fmtInt(c.place)} of all creators`, true],
  ["Est. revenue per day", ({ s }) => s.rev.mid, ({ s }) => fmtUsd(s.rev.mid), ({ s }) => between(s.rev), true],
  ["Est. all earned", ({ s }) => s.earned.mid, ({ s }) => fmtUsd(s.earned.mid), ({ s }) => between(s.earned), true],
  ["Visits per day", ({ s }) => s.visitsDay, ({ s }) => fmtCompact(s.visitsDay), () => "", true],
  ["Total visits", ({ s }) => s.visits, ({ s }) => fmtCompact(s.visits), () => "", true],
  [`Over ${fmtInt(HIT_PLAYERS)} players now`, ({ s }) => s.hits, ({ s }) => n(s.hits, "game"), ({ s }) => `of ${fmtInt(s.games)} in the catalog`, true],
  ["Biggest game's share", ({ s }) => s.top?.share ?? 0, ({ s }) => (s.top ? pct(s.top.share) : "–"), ({ s }) => leaning(s), false],
];
function Versus({ sides, remove }: { sides: [Side, Side]; remove: () => void }) {
  return (
    <section className="panel p-5"><h2 className="sr-only">Side by side</h2><div className="grid grid-cols-2 gap-x-4 sm:grid-cols-[clamp(110px,20vw,190px)_minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-6">
      <span className="hidden sm:block" />{sides.map(({ c, color }, i) => <div key={keyOf(c)} className="relative min-w-0 pb-3"><GameIcon g={c.games[0]!} size={44} />{i ? <Link href={creatorHref(c)} onClick={() => sound.play("click")} className="mt-2 block truncate font-semibold hover:text-accent">{c.name}</Link> : <span className="mt-2 block truncate font-semibold">{c.name}</span>}<span className="flex items-center gap-2 text-[13px] text-soft"><i className="h-[3px] w-4 shrink-0 rounded" style={{ background: color }} aria-hidden="true" /><span className="truncate">{c.type}, {n(c.games.length, "game")}</span></span>
        {i === 1 && <><Incoming c={c} /><button type="button" aria-label={`Remove ${c.name} from the comparison`} onClick={remove} className="absolute top-0 right-0 p-2 text-soft hover:text-ink"><X className="size-4" aria-hidden="true" /></button></>}</div>)}
      {ROWS.map(([label, get, fmt, note, win], row) => {
        const v = sides.map(get), max = label.endsWith("share") ? 100 : Math.max(...v, 1e-9);
        return [<span key={label} className="col-span-2 border-t border-line pt-3 text-soft max-sm:text-[13px] sm:col-span-1 sm:py-3">{label}</span>, ...sides.map((x, i) => <div key={label + i} className="min-w-0 pt-1 pb-3 sm:border-t sm:border-line sm:pt-3"><span className="num flex items-center gap-2 text-[16px] font-semibold">{fmt(x)}{win && v[0] !== v[1] && v[i] === Math.max(...v) && <Trophy className="size-3.5 text-warn" aria-label="higher" />}</span>
          <span className="num block text-[13px] text-soft">{note(x)}</span>
          <span aria-hidden="true" className="mt-1.5 block h-1.5 rounded bg-raise"><motion.span className="block h-full rounded" style={{ background: x.color }} initial={{ width: 0 }} animate={{ width: `${(v[i]! / max) * 100}%` }} transition={{ duration: 0.7, delay: 0.05 + row * 0.04, ease: [0.2, 0.8, 0.3, 1] }} /></span></div>)];
      })}</div></section>
  );
}

function Milestones({ sides }: { sides: Side[] }) {
  return (
    <section className="panel p-5"><h2 className="text-[16px] font-semibold">How far {sides.length > 1 ? "their" : "its"} games got</h2><p className="mt-0.5 text-[13px] text-soft">Games that reached each number of total visits, out of {sides.map(({ s }) => fmtInt(s.games)).join(" and ")}.</p>
      <dl className="mt-3 space-y-2.5">{sides[0]!.s.milestones.map((m, i) => <div key={m.visits} className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-3"><dt className="num text-soft">{fmtCompact(m.visits)}+</dt>
        <dd className="space-y-1">{sides.map(({ c, s, color }) => { const got = s.milestones[i]!.games; return <span key={keyOf(c)} className="flex items-center gap-3"><span aria-hidden="true" className="h-2 flex-1 rounded bg-raise"><motion.span className="block h-full rounded" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${(got / s.games) * 100}%` }} transition={{ duration: 0.7, delay: i * 0.05, ease: [0.2, 0.8, 0.3, 1] }} /></span>{sides.length > 1 && <span className="sr-only">{c.name}</span>}<b className="num w-8 text-right font-semibold">{fmtInt(got)}</b></span>; })}</dd></div>)}</dl></section>
  );
}

function Themes({ sides }: { sides: Side[] }) {
  return (
    <section className="panel p-5"><h2 className="text-[16px] font-semibold">{sides.length > 1 ? "What they make" : "What it makes"}</h2><p className="mt-0.5 text-[13px] text-soft">Share of total visits by subgenre.</p>
      {sides.map(({ c, s, color }) => <div key={keyOf(c)} className="mt-3">{sides.length > 1 && <h3 className="flex items-center gap-2 text-[13px] font-medium"><i className="size-2.5 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" /><span className="truncate">{c.name}</span></h3>}
        <ul>{s.themes.slice(0, sides.length > 1 ? 3 : 5).map((t) => <li key={t.name} className="flex items-baseline gap-3 border-t border-line py-2 first:border-0"><span className="min-w-0 flex-1 truncate">{t.name}</span><span className="num text-[13px] text-soft">{n(t.games, "game")}</span><b className="num w-11 text-right font-semibold">{s.visits ? pct(t.share) : "–"}</b></li>)}</ul></div>)}
      <p className="num mt-2 border-t border-line pt-3 text-[13px] text-soft">{sides.map(({ c, s }) => <span key={keyOf(c)} className="block">{sides.length > 1 && `${c.name}: `}{sides.length > 1 ? "newest" : "Newest"} game created {fmtAge(s.newest)} ago, last update {fmtAge(s.updated)} ago.</span>)}</p></section>
  );
}

const SORTS: [string, string, (g: ExplorerRow) => number | null][] = [["playing", "Players", (g) => g.playing], ["visits", "Visits", (g) => g.visits], ["revenue", "Est. revenue", (g) => g.rev?.mid ?? null], ["new", "Newest", (g) => (g.createdAt ? Date.parse(g.createdAt) : null)]];
function Games({ sides }: { sides: Side[] }) {
  const [sort, setSort] = useState("playing"), [at, setAt] = useState(0), [all, setAll] = useState(false), side = sides[at] ?? sides[0]!;
  const by = SORTS.find(([k]) => k === sort)![2], list = useMemo(() => [...side.c.games].sort((a, b) => (by(b) ?? -1) - (by(a) ?? -1)), [side, by]);
  const col = (k: string) => (sort === k ? "" : "hidden sm:table-cell");
  return (
    <section className="panel overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-4"><h2 className="text-[16px] font-semibold">Games</h2>
      <div className="flex min-w-0 max-w-full flex-wrap gap-3">{sides.length > 1 && <div className="seg max-w-full" role="group" aria-label="Creator">{sides.map(({ c }, i) => <button key={keyOf(c)} type="button" className="min-w-0 max-w-44 truncate" aria-pressed={side === sides[i]} onClick={() => { sound.play("step", i); setAt(i); setAll(false); }}>{c.name}</button>)}</div>}
        <div className="seg" role="group" aria-label="Order by">{SORTS.map(([k, l], i) => <button key={k} type="button" className="max-sm:!px-2" aria-pressed={sort === k} onClick={() => { sound.play("step", i); setSort(k); }}>{l}</button>)}</div></div></div>
      <table className="data border-t border-line"><thead><tr><th className="hidden w-10 sm:table-cell"><span className="sr-only">Watch</span></th><th className="text-left">Game</th><th className={`text-right ${col("playing")}`}>Players</th><th className="hidden text-right md:table-cell">24h</th><th className={`text-right ${col("visits")}`}>Total visits</th><th className={`text-right ${col("revenue")}`}>Est. revenue per day</th><th className={`text-right lg:table-cell ${sort === "new" ? "" : "hidden"}`}>Created</th></tr></thead>
        <tbody>{list.slice(0, all ? undefined : SHOWN).map((g) => <tr key={g.id} className="relative"><td className="hidden !pr-0 sm:table-cell"><StarButton g={g} /></td>
          <td className="w-full max-w-0"><div className="flex items-center gap-3"><GameIcon g={g} /><div className="min-w-0"><Link href={`/games/${g.id}`} onClick={() => sound.play("click")} className="block truncate font-medium after:absolute after:inset-0">{g.name}</Link><span className="block truncate text-[13px] text-soft">{g.sub ?? (g.genre === "All" ? null : g.genre) ?? "No genre set"}</span></div></div></td>
          <td className={`text-right text-[15px] font-semibold ${col("playing")}`}><Playing g={g} /></td><td className="hidden text-right md:table-cell"><Delta v={g.delta} from={g.deltaFrom} /></td><td className={`num text-right ${col("visits")}`}>{fmtCompact(g.visits)}</td><td className={`text-right ${col("revenue")}`}><Revenue rev={g.rev} /></td><td className={`num whitespace-nowrap text-right lg:table-cell ${sort === "new" ? "" : "hidden"}`}>{g.createdAt ? fmtDate(g.createdAt) : "–"}</td></tr>)}</tbody></table>
      {list.length > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" onClick={() => { sound.play("open"); setAll(!all); }}>{all ? "Show fewer" : `Show all ${fmtInt(list.length)} games`}</button>}
      <Link href={`/games?creator=${keyOf(side.c)}`} className="block border-t border-line p-3 text-center text-[13px] text-soft hover:text-ink">Open in Games, with filters and CSV</Link></section>
  );
}

function CreatorPicker({ exclude, onPick }: { exclude: string; onPick: (k: CreatorKey) => void }) {
  const [q, setQ] = useState(""), [term, setTerm] = useState(""), label = "Compare with another creator";
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 220); return () => clearTimeout(t); }, [q]);
  const r = useQuery({ queryKey: ["pick-creator", term], enabled: term.length > 1, queryFn: () => api<CreatorPage>(`/api/creators?limit=8&q=${encodeURIComponent(term)}`) });
  const rows = term.length > 1 ? (r.data?.rows ?? []).filter((c) => keyOf(c) !== exclude).slice(0, 6) : [];
  const pick = (c: CreatorKey) => { onPick({ type: c.type, id: c.id }); setQ(""); setTerm(""); };
  const first = useEnterPick(q.trim() === term && !r.isPending, rows[0], pick);
  return (
    <div className="relative">
      <input type="search" className="ctl w-68 max-w-full" value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); first.cancel(); }} onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); first.cancel(); } else if (e.key === "Enter" && q.trim().length > 1) first.enter(); }} placeholder={label} aria-label={label} />
      {rows.length > 0 && <ul className="absolute top-full left-0 z-20 mt-1 w-72 animate-rise overflow-hidden rounded-xl border border-line bg-raise p-1">{rows.map((c) => <li key={keyOf(c)}><button type="button" className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-line" onClick={() => pick(c)}><GameIcon g={c.top} size={28} /><span className="min-w-0 flex-1"><span className="block truncate">{c.name}</span><span className="block truncate text-[13px] text-soft">{n(c.games, "game")}</span></span><span className="num text-[13px] text-soft">{fmtCompact(c.playing)}</span></button></li>)}</ul>}
      {term.length > 1 && r.isSuccess && !rows.length && <p role="status" className="absolute top-full left-0 z-20 mt-1 w-72 rounded-xl border border-line bg-raise p-3 text-[13px] text-soft">No other creator matches.</p>}
    </div>
  );
}
