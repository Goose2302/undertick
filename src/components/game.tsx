"use client";
import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";
import { ExternalLink, Rocket, Scale, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { useEnterPick } from "@/lib/enter";
import { fmtAge, fmtAgo, fmtCompact, fmtDate, fmtInt, fmtPeriod, fmtRate, fmtUsd } from "@/lib/format";
import { everyLabel, hasGaps } from "@/lib/gaps";
import { playersBefore, visitsBefore } from "@/lib/past";
import { launchAge } from "@/lib/launch";
import { useLive } from "@/lib/live-store";
import { ageInDays, basket, BASIS_LABEL, CONVERSION, CREATOR_PAYOUT_DAY, DEFAULT_BASKET, DEV_SHARE, DEVEX_RATE, earnedSinceRelease, earningAtRank, formatFactor, RECENT_DAYS } from "@/lib/revenue";
import { sound } from "@/lib/sound";
import { creatorHref } from "@/lib/studio";
import { TIMEFRAMES, type ExplorerPage, type ExplorerRow, type GameDetail, type Series, type Timeframe } from "@/lib/types";
import { Backdrop, StarButton, Tilt } from "./fx";
import { PassCheckPanel } from "./pass-check";
import { LIVE_SPANS, LiveChart, type LiveSpan } from "./live-chart";
import { rateOf, RealSales, SalesNow, Shop } from "./sales";
import { Delta, GameIcon, GameName, LoadError, Playing, Revenue, Spark } from "./bits";

const Plot = dynamic(() => import("./plot").then((m) => m.Plot), { ssr: false, loading: () => <div className="h-[340px]" /> });
/** Fissi per posizione: togliere un confronto non ricolora gli altri. */
export const COLORS = ["#3a9fd4", "#c08a2c", "#9a74e8", "#cf5f86"];
type Other = { id: number; name: string; slot: number; rate: number | null };
type Metric = "avg" | "visits" | "sales";
const METRICS: [Metric, string][] = [["avg", "Players"], ["visits", "Visits"], ["sales", "Sales"]];

export function Game({ id }: { id: number }) {
  const d = useQuery({ queryKey: ["game", id], queryFn: () => api<GameDetail>(`/api/games/${id}`), refetchInterval: 60_000 });
  const [others, setOthers] = useState<Other[]>([]), [metric, setMetric] = useState<Metric>("avg");
  const mine = useQuery({ queryKey: ["my"], queryFn: () => api<{ games: { id: number }[] }>("/api/my/games"), enabled: metric === "sales", staleTime: 60_000 });
  const tick = useLive((s) => s.ticks[id]);
  useEffect(() => { if (tick && tick.dir !== 0) sound.play("tick"); }, [tick]);
  const toggle = (g: ExplorerRow | Other) => {
    sound.play("click");
    setOthers((o) => {
      if (o.some((x) => x.id === g.id)) return o.filter((x) => x.id !== g.id);
      const slot = [1, 2, 3].find((s) => !o.some((x) => x.slot === s)); // il colore resta legato al gioco
      return slot ? [...o, { id: g.id, name: g.name, slot, rate: "rate" in g ? g.rate : rateOf(g)?.mid ?? null }] : o;
    });
  };
  if (d.isError) return <main className="p-7"><LoadError what="The game" error={d.error} retry={() => void d.refetch()} /></main>;
  if (!d.data) return <main className="min-h-[70vh] p-7 text-soft" aria-busy="true">Loading the game</main>;
  const { game: g, store, ranks, place, similar } = d.data;
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <header className="relative isolate flex flex-wrap items-center gap-4">
        <Backdrop src={g.icon} /><Tilt><GameIcon g={g} size={84} /></Tilt>
        <div className="min-w-0 flex-1 basis-60"><h1 className="text-[24px] font-semibold leading-tight tracking-tight">{g.name}</h1>
          <p className="mt-1 text-soft">by {g.creator ? <Link href={g.by ? creatorHref(g.by) : `/games?q=${encodeURIComponent(g.creator)}`} className="text-ink underline decoration-line underline-offset-3 hover:decoration-ink">{g.creator}</Link> : "creator not read yet"}
            {[g.genre, g.sub, g.price ? `${fmtInt(g.price)} Robux to play` : null].filter(Boolean).map((x) => <span key={x}>, {x}</span>)}</p></div>
        <StarButton g={g} label />
        <Link href={`/compare?ids=${g.id}`} className="ctl inline-flex items-center gap-2"><Scale className="size-4" aria-hidden="true" />Compare</Link>
        {launchAge(g) !== null && <Link href={`/launches?game=${g.id}`} className="ctl inline-flex items-center gap-2" title="Its visits next to those of successful games of the same age"><Rocket className="size-4" aria-hidden="true" />Launch check</Link>}
        {g.placeId && <a href={`https://www.roblox.com/games/${g.placeId}`} target="_blank" rel="noreferrer" className="ctl inline-flex items-center gap-2">Open on Roblox<ExternalLink className="size-4" aria-hidden="true" /></a>}
      </header>
      <Facts g={g} place={place} />
      <History g={g} others={others} toggle={toggle} metric={metric} setMetric={setMetric} />
      {metric === "sales" && <>{mine.data?.games.some((x) => x.id === g.id) && <RealSales id={g.id} name={g.name} />}<Shop g={g} /></>}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <RevenuePanel g={g} place={place} hasStore={!!store} earning={ranks.find((r) => r.id === "top-earning")?.rank ?? null} />
          <section className="panel p-5"><h2 className="text-[16px] font-semibold">On the Roblox charts</h2>
            {ranks.length ? <ul className="mt-2">{ranks.map((r) => <li key={r.id}><Link href={`/charts?id=${encodeURIComponent(r.id)}`} className="flex justify-between gap-3 border-t border-line py-2 hover:text-accent first:border-0"><span>{r.name}</span><b className="num font-semibold">#{r.rank}</b></Link></li>)}</ul> : <p className="mt-2 text-soft">Not on any chart right now.</p>}</section>
        </div>
        <PassCheckPanel id={g.id} readAt={store?.at ?? null} />
      </div>
      {similar.length > 0 && <section className="panel overflow-hidden"><h2 className="px-5 pt-5 pb-2 text-[16px] font-semibold">Similar games{g.sub ?? g.genre ? `, ${g.sub ?? g.genre}` : ""}</h2>
        <table className="data"><thead><tr><th className="text-left">Game</th><th className="text-right">Players</th><th className="text-right">24h</th><th className="hidden text-left md:table-cell">Trend</th><th className="hidden text-right sm:table-cell">Est. revenue per day</th><th><span className="sr-only">Compare</span></th></tr></thead>
          <tbody>{similar.map((s) => { const on = others.some((o) => o.id === s.id); return (
            <tr key={s.id} className="relative"><td className="w-full max-w-0"><GameName g={s} /></td><td className="text-right font-semibold"><Playing g={s} /></td><td className="text-right"><Delta v={s.delta} from={s.deltaFrom} /></td><td className="hidden md:table-cell"><Spark data={s.spark} /></td><td className="hidden text-right sm:table-cell"><Revenue rev={s.rev} /></td>
              <td className="text-right"><button type="button" className="ctl relative z-10 whitespace-nowrap" aria-pressed={on} disabled={!on && others.length >= 3} aria-label={`${on ? "Remove" : "Compare"} ${s.name}`} onClick={() => toggle(s)}>{on ? "Remove" : "Compare"}</button></td></tr>); })}</tbody></table></section>}
    </main>
  );
}

function Facts({ g, place }: { g: ExplorerRow; place: GameDetail["place"] }) {
  const cells: [string, React.ReactNode, React.ReactNode][] = [
    ["Players now", <Playing key="p" g={g} />, `#${fmtInt(place.playing)} of ${fmtInt(place.games)}`],
    ["24h change", <Delta key="d" v={g.delta} from={g.deltaFrom} />, g.deltaFrom ? `compared with ${fmtAgo(g.deltaFrom)}` : g.delta === null ? "no reading from yesterday" : "same time yesterday"],
    ["Highest peak", g.record?.atLeast ? <span key="k" title="The source gives a minimum, not the exact number">{fmtInt(g.peak)}+</span> : fmtInt(g.peak), g.record
      ? <>{fmtPeriod(g.record.since, g.record.until)}, <a className="underline hover:text-ink" href={g.record.url} target="_blank" rel="noreferrer">{g.record.source}</a>{g.peakSeen !== null && <span className="block">Undertick has seen {fmtInt(g.peakSeen)}</span>}</>
      : !g.peak || !g.peakSeenAt ? "" : <>{fmtDate(g.peakSeenAt)}{g.firstSampleAt && <span className="block" title="Roblox does not publish past players and no source we use has an older record for this game">read since {fmtDate(g.firstSampleAt)}</span>}</>],
    ["Visits per day", fmtCompact(g.visitsDay), `${fmtCompact(g.visits)} in total`],
    ["Rating", g.like === null ? "–" : `${Math.round(g.like)}%`, `${fmtCompact(g.favorites)} favorites`],
    ["Updated", `${fmtAge(g.updatedAt)} ago`, g.createdAt ? `released ${fmtDate(g.createdAt)}` : ""],
  ];
  return <dl className="panel grid grid-cols-2 gap-px overflow-hidden !bg-line md:grid-cols-3 xl:grid-cols-6">{cells.map(([k, v, n]) => <div key={k} className="bg-panel p-4"><dt className="text-[13px] text-soft">{k}</dt><dd className="mt-1 text-[21px] font-semibold leading-tight tracking-tight">{v}</dd><dd className="num mt-0.5 text-[13px] text-soft">{n}</dd></div>)}</dl>;
}

function History({ g, others, toggle, metric, setMetric }: { g: ExplorerRow; others: Other[]; toggle: (g: ExplorerRow | Other) => void; metric: Metric; setMetric: (m: Metric) => void }) {
  const [tf, setTf] = useState<Timeframe>("24h"), [table, setTable] = useState(false), [near, setNear] = useState<LiveSpan | null>("live");
  // Le viste live mostrano solo i giocatori di questo gioco: con un confronto o un'altra misura si torna al periodo scelto.
  const live = metric === "avg" && !others.length ? near : null;
  const rate = rateOf(g)?.mid ?? null, all: Other[] = [{ id: g.id, name: g.name, slot: 0, rate }, ...others];
  const sales = metric === "sales", num = sales ? fmtRate : fmtInt;
  const qs = useQueries({ queries: all.map((x) => ({ queryKey: ["series", x.id, tf], queryFn: () => api<Series>(`/api/games/${x.id}/series?tf=${tf}`), refetchInterval: 60_000, placeholderData: keepPreviousData })) });
  const stamp = qs.map((q) => q.dataUpdatedAt).join() + metric + all.map((o) => `${o.id}:${o.rate}`).join();
  const lines = useMemo(() => all.map((x, i) => {
    const h = qs[i]?.data, data = (h?.points ?? []).flatMap((p) => {
      const v = metric === "sales" ? (x.rate === null ? null : p.avg * x.rate) : p[metric];
      return v === null ? [] : [[p.t * 1000, metric === "sales" ? v : Math.round(v)] as [number, number]];
    });
    // Le vendite seguono la stima di oggi: sul passato non direbbero niente di vero.
    const before = !h || metric === "sales" ? undefined : metric === "avg" ? playersBefore(h.pastPlayers, data[0]) : visitsBefore(h.pastVisits, h.bucketSec);
    return { key: String(x.id), name: x.name, color: COLORS[x.slot]!, data, before, bucketSec: h?.bucketSec };
  }), [stamp]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = qs[0]?.data, main = lines[0]!.data, vals = main.map((p) => p[1]);
  const old = lines.some((l) => l.before);
  const short = s?.historyFrom && s.requestedFrom && s.historyFrom > s.requestedFrom + 3600;
  const events = useMemo(() => (s?.events ?? []).filter((e) => main.length && e.t * 1000 >= main[0]![0]), [s, main]);
  const dayScale = (s?.bucketSec ?? 0) >= 86_400, skipped = metric === "visits" && !!s && s.points.some((p, i) => i > 0 && p.t - s.points[i - 1]!.t > s.bucketSec * 1.5);
  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="seg" role="group" aria-label="Metric">{METRICS.map(([k, l], i) => <button key={k} type="button" aria-pressed={metric === k} onClick={() => { sound.play("step", i); setMetric(k); }}>{l}</button>)}</div>
        <div className="seg max-w-full flex-wrap" role="group" aria-label="Period">
          {metric === "avg" && !others.length && LIVE_SPANS.map(([k, l], i) => <button key={k} type="button" aria-pressed={live === k} className="inline-flex items-center gap-1.5" onClick={() => { sound.play("step", i); setNear(k); }}>{k === "live" && <i className="size-1.5 rounded-full bg-up" aria-hidden="true" />}{l}</button>)}
          {TIMEFRAMES.map((t, i) => <button key={t} type="button" aria-pressed={!live && tf === t} onClick={() => { sound.play("step", i + LIVE_SPANS.length); setNear(null); setTf(t); }}>{t === "ALL" ? "All" : t}</button>)}</div>
      </div>
      {live && <LiveChart id={g.id} name={g.name} span={live} />}
      {sales && <SalesNow g={g} />}
      {!live && s && (vals.length > 1 || (metric === "visits" && (vals.length > 0 || old))) && <p className="num mt-4 flex flex-wrap gap-x-5 text-[13px] text-soft">{metric === "visits" && <span className="text-ink">Visits every {everyLabel(s.bucketSec)}</span>}{vals.length > 1 && old && s.historyFrom && <span>Since {fmtDate(s.historyFrom * 1000)}</span>}{vals.length > 1 && ([["High", Math.max(...vals)], ["Average", vals.reduce((a, b) => a + b, 0) / vals.length], ["Low", Math.min(...vals)]] as const).map(([l, v]) => <span key={l}>{l} <b className="font-semibold text-ink">{num(v)}</b></span>)}</p>}
      {!live && <div className="mt-2">
        {qs[0]?.isError ? <LoadError what="The history" error={qs[0].error!} retry={() => void qs[0]!.refetch()} />
          : s && main.length < 2 && !old ? <p className="grid h-[340px] place-items-center text-center text-soft">{sales && rate === null ? "There is no estimate to draw without players or a recent reading." : metric === "visits" ? "Counting visits takes more readings. Undertick reads the biggest games every 5 minutes." : "There is only one reading so far. The curve builds up with the next ones."}</p>
          : <Plot lines={lines} events={metric === "avg" ? events : []} height={340} live={tf === "24h"} dayScale={dayScale} format={num} label={`${sales ? "Estimated purchases per hour" : metric === "avg" ? "Players" : "Visits"} for ${g.name}, period ${tf}`} />}
      </div>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {all.length > 1 && all.map((x) => <span key={x.id} className="inline-flex min-h-8 max-w-60 items-center gap-2 rounded-lg bg-raise px-2.5"><i className="h-[3px] w-3 rounded" style={{ background: COLORS[x.slot] }} /><span className="truncate">{x.name}</span>{x.slot > 0 && <button type="button" aria-label={`Remove ${x.name} from the comparison`} onClick={() => toggle(x)} className="-mr-1 p-1 text-soft hover:text-ink"><X className="size-3.5" /></button>}</span>)}
        {others.length < 3 && <GamePicker exclude={all.map((x) => x.id)} onPick={toggle} />}
        {!live && <button type="button" className="ctl ml-auto" aria-pressed={table} onClick={() => setTable(!table)}>Table</button>}
      </div>
      {!live && metric !== "visits" && s && lines.some(hasGaps) && <p className="mt-3 text-[13px] text-soft">The dashed line joins two readings with none in between, for example while Undertick was closed.</p>}
      {sales && <p className="mt-3 text-[13px] text-soft">This is an estimate: today's revenue estimate divided by a typical purchase of {fmtInt(basket(g.passMedian))} Robux, following the players online. Roblox does not publish sales of other people's games. If this game is yours, connect it in <Link className="underline" href="/my-games">My Games</Link> to see the real ones here.</p>}
      {skipped && <p className="mt-3 text-[13px] text-soft">Where readings are missing, the visits made in between are shared equally over that time.</p>}
      {short && !live && <p className="mt-3 text-[13px] text-soft">Undertick's readings for this game start on {fmtDate(s!.historyFrom! * 1000)}. <PastNote s={s!} metric={metric} /></p>}
      {table && !live && s && <div className="mt-3 max-h-72 overflow-auto"><table className="data num whitespace-nowrap"><thead><tr><th className="text-left">When</th><th className="text-right">Average players</th><th className="text-right">High</th><th className="text-right">Visits</th>{sales && <th className="text-right">Est. purchases per hour</th>}</tr></thead><tbody>{[...(s?.points ?? [])].reverse().map((p) => <tr key={p.t}><td>{new Date(p.t * 1000).toLocaleString("en-US", dayScale ? { dateStyle: "medium" } : { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })}</td><td className="text-right">{fmtInt(p.avg)}</td><td className="text-right">{fmtInt(p.max)}</td><td className="text-right">{fmtInt(p.visits)}</td>{sales && <td className="text-right">{rate === null ? "–" : fmtRate(p.avg * rate)}</td>}</tr>)}
        {metric === "avg" && [...s!.pastPlayers].reverse().map((p) => <tr key={`${p.t}${p.record}`}><td>{fmtDate(p.t * 1000)}, {p.source}</td><td className="text-right">{p.record ? "–" : fmtInt(p.players)}</td><td className="text-right">{p.record ? fmtInt(p.players) : "–"}</td><td className="text-right">–</td></tr>)}
        {metric === "visits" && [...s!.pastVisits].reverse().map((p) => <tr key={p.from}><td>{fmtDate(p.from * 1000)} to {fmtDate(p.to * 1000)}</td><td className="text-right">–</td><td className="text-right">–</td><td className="text-right">{fmtInt((p.perDay * s!.bucketSec) / 86_400)} on average</td></tr>)}</tbody></table></div>}
    </section>
  );
}

/** Le licenze delle letture altrui chiedono la citazione ovunque si mostrano. */
export function PastSources({ of }: { of: { source: string | null; url: string | null }[] }) {
  const cited = [...new Map(of.flatMap((p) => (p.source && p.url ? [[p.source, p.url] as const] : [])))];
  return cited.length > 0 && <> Source: {cited.map(([name, url], i) => <span key={name}>{i > 0 && ", "}<a className="underline" href={url} target="_blank" rel="noreferrer">{name}</a></span>)}.</>;
}

/** Dice da dove viene la parte vecchia del grafico, o perché manca. */
function PastNote({ s, metric }: { s: Series; metric: Metric }) {
  if (metric === "sales") return <>The estimate follows the players online, so it starts there too.</>;
  const from = <PastSources of={metric === "avg" ? s.pastPlayers : s.pastVisits} />;
  if (metric === "visits") return s.pastVisits.length ? <>The dashed line before that is the real average between two known visit totals, starting from zero on release day. It does not show the ups and downs in between.{from}</> : <>The visit totals we know are too far apart to say how this period went. Try All.</>;
  if (!s.pastPlayers.length) return <>Roblox does not publish older player counts and no source we can use has them for this period.{s.pastVisits.length > 0 && " Visits goes back further."}</>;
  const read = s.pastPlayers.some((p) => !p.record), top = s.pastPlayers.some((p) => p.record);
  return <>{read && "The dots before that are single readings made by others. The dotted line only joins them, players may have been higher or lower in between. "}{top && "The diamond is the highest peak anyone has reported. "}{from}</>;
}

export function GamePicker({ exclude, onPick, up = true, label = "Compare with another game" }: { up?: boolean; label?: string; exclude: number[]; onPick: (g: ExplorerRow) => void }) {
  const [q, setQ] = useState(""), [term, setTerm] = useState("");
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 220); return () => clearTimeout(t); }, [q]);
  const r = useQuery({ queryKey: ["pick", term], enabled: term.length > 1, queryFn: () => api<ExplorerPage>(`/api/explorer?limit=8&q=${encodeURIComponent(term)}`) });
  const rows = term.length > 1 ? (r.data?.rows ?? []).filter((x) => !exclude.includes(x.id)).slice(0, 6) : [];
  const pick = (g: ExplorerRow) => { onPick(g); setQ(""); setTerm(""); };
  const first = useEnterPick(q.trim() === term && !r.isPending, rows[0], pick);
  return (
    <div className="relative">
      <input type="search" className="ctl w-68 max-w-full" value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); first.cancel(); }} onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); first.cancel(); } else if (e.key === "Enter" && q.trim().length > 1) first.enter(); }} placeholder={label} aria-label={label} />
      {rows.length > 0 && <ul className={`absolute ${up ? "bottom-full mb-1" : "top-full mt-1"} left-0 z-20 w-72 animate-rise overflow-hidden rounded-xl border border-line bg-raise p-1`}>{rows.map((g) => <li key={g.id}><button type="button" className="flex w-full items-center gap-2.5 rounded-lg p-2 text-left hover:bg-line" onClick={() => pick(g)}><GameIcon g={g} size={28} /><span className="min-w-0 flex-1 truncate">{g.name}</span><span className="num text-[13px] text-soft">{fmtCompact(g.playing)}</span></button></li>)}</ul>}
      {term.length > 1 && r.isSuccess && !rows.length && <p role="status" className={`absolute ${up ? "bottom-full mb-1" : "top-full mt-1"} left-0 z-20 w-72 rounded-xl border border-line bg-raise p-3 text-[13px] text-soft`}>No other game in the catalog matches.</p>}
    </div>
  );
}

function RevenuePanel({ g, place, hasStore, earning }: { g: ExplorerRow; place: GameDetail["place"]; hasStore: boolean; earning: number | null }) {
  const [month, setMonth] = useState(false), k = month ? 30 : 1, r = g.rev;
  const ranked = earning !== null && r !== null && r.factor !== null;
  const all = r && earnedSinceRelease({ ...g, visitsDay: g.earned?.pace ?? g.visitsDay, ageDays: ageInDays(g.createdAt), day: g.earned?.day ?? r.mid, ranked }), young = !!all && all.recent.days < RECENT_DAYS;
  // Al passo di oggi le visite di sempre starebbero in meno di un anno: chiamarle "ultimi 12 mesi" sarebbe falso.
  const pace = g.earned?.pace ?? g.visitsDay ?? 0, early = !!all && !young && pace > 0 && all.before.visits < 1;
  const n = all && pace > 0 ? Math.round(all.recent.visits / pace) : 0, paceDays = n < 1 ? "less than a day" : n === 1 ? "one day" : `${fmtInt(n)} days`;
  const factor = formatFactor(g.genre, g.sub), pc = (v: number) => `${(v * 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
  const row = (label: string, value: string, note: string) => <tr key={label}><td className="!pl-0">{label}</td><td className="num whitespace-nowrap text-right font-medium">{value}</td><td className="hidden !pr-0 text-soft sm:table-cell">{note}</td></tr>;
  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-[16px] font-semibold">Estimated revenue for the creator</h2>
        <div className="seg">{([[false, "Per day"], [true, "Per month"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={month === v} onClick={() => { sound.play("click"); setMonth(v); }}>{l}</button>)}</div></div>
      {!r ? <p className="mt-3 text-soft">It arrives with the first reading of the game.</p> : <>
        <p className="num mt-3 text-[34px] font-semibold leading-none tracking-tight">{fmtUsd(r.mid * k)}</p>
        <p className="num mt-2 text-soft">between {fmtUsd(r.low * k)} and {fmtUsd(r.high * k)}. Ranked #{fmtInt(place.revenue)} of {fmtInt(place.games)} games by estimated revenue.</p>
        <table className="data mt-4"><caption className="pb-2 text-left font-medium">How we get there</caption><tbody>
          {ranked ? <>
            {row("Top Earning position", `#${earning}`, "real data, Robux spent in the last 7 days")}
            {row("All creators together", `${fmtUsd(CREATOR_PAYOUT_DAY)} a day`, "real data, paid by Roblox in Q3 2026")}
            {row("Share for this position", pc(earningAtRank(earning) / CREATOR_PAYOUT_DAY), "estimate, fitted to what Roblox says its top creators earn")}
            {row("Visits per day", fmtInt(g.visitsDay), r.basis ? `real data, ${BASIS_LABEL[r.basis]}, not used here` : `${BASIS_LABEL[0]}, not used here`)}
          </> : <>
            {row("Visits per day", fmtInt(g.visitsDay), r.basis ? `real data, ${BASIS_LABEL[r.basis]}` : BASIS_LABEL[0])}
            {row("Visits that buy", pc(CONVERSION.mid), `assumption, from ${pc(CONVERSION.low)} to ${pc(CONVERSION.high)}`)}
            {row("Spend per purchase", `${fmtInt(basket(g.passMedian))} Robux`, g.passMedian !== null ? `median game pass price, ${fmtInt(g.passMedian)} Robux` : hasStore ? `no game passes on sale, using ${DEFAULT_BASKET}` : `prices not read yet, using ${DEFAULT_BASKET}`)}
            {row("Game type", factor > 1 ? "+30%" : factor < 1 ? "−30%" : "no adjustment", factor > 1 ? "progression games, people buy more" : factor < 1 ? "light format, people buy less" : g.sub ?? g.genre ?? "")}
            {row("Creator share", pc(DEV_SHARE), "after the Roblox fee")}
            {row("DevEx rate", `$${DEVEX_RATE}`, "per Robux")}
            {r.factor !== null && r.factor < 0.98 && row("Real earning order", `×${r.factor.toLocaleString("en-US", { maximumFractionDigits: 2 })}`, "not on Top Earning, so it earns less than the last game there")}
          </>}
        </tbody></table>
        {all && <div className="mt-6 border-t border-line pt-5">
          <h3 className="text-[16px] font-semibold">All earned{g.createdAt ? ` since ${fmtDate(g.createdAt)}` : ""}</h3>
          <p className="num mt-3 text-[34px] font-semibold leading-none tracking-tight">{fmtUsd(all.mid)}</p>
          <p className="num mt-2 text-soft">estimate, between {fmtUsd(all.low)} and {fmtUsd(all.high)}, for {fmtCompact(g.visits)} visits since release.</p>
          <table className="data mt-4"><caption className="pb-2 text-left font-medium">How we get there</caption><tbody>
            {row(young || early ? "Since release" : "Last 12 months", fmtUsd(all.recent.usd), (young || early) && pace > 0 ? `${fmtCompact(all.recent.visits)} visits, as many as ${paceDays} at the recent pace, ${fmtUsd(g.earned?.day ?? r.mid)} a day` : `${fmtCompact(all.recent.visits)} visits, at ${fmtUsd(g.earned?.day ?? r.mid)} a day, the average of our daily estimates`)}
            {all.before.visits >= 1 && row(young ? "Busier days before" : "Before that", fmtUsd(all.before.usd), `${fmtCompact(all.before.visits)} visits, ${r.factor === null ? "at the usual rate for this kind of game" : "halfway between the recent rate and the usual one for this kind of game"}`)}
          </tbody></table>
          <p className="mt-3 text-[13px] text-soft">The visits are real, counted by Roblox since release. What a visit earned in the past is not published, so an old game may have made quite a bit more or less.</p>
        </div>}
        <p className="mt-3 text-[13px] text-soft">{ranked ? "Roblox publishes the order of the top games and the average income of its top creators, not the income of each game." : <>The calculation is the one <a className="underline" href="https://rotrack.io/methodology" target="_blank" rel="noreferrer">RoTrack describes</a>.</>} Ads shown before joining are not included, Roblox has not published what they pay. Only the creator sees the real income: if this game is yours, connect it in <Link className="underline" href="/my-games">My Games</Link>.</p>
      </>}
    </section>
  );
}
