"use client";
import { keepPreviousData, useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAge, fmtCompact, fmtInt, fmtPeriod } from "@/lib/format";
import { orderByPlayers, useLive } from "@/lib/live-store";
import { sound } from "@/lib/sound";
import { TIMEFRAMES, type ExplorerPage, type ExplorerRow, type SortKey, type Timeframe } from "@/lib/types";
import { Delta, Earned, GameName, LoadError, Playing, Revenue, Spark } from "./bits";
import { StarButton } from "./fx";
import { useOverview } from "./providers";

const DEFAULTS = { q: "", tier: "all", like: "0", age: "any", upd: "any", fmt: "any", genre: "", creator: "", tf: "24h", sort: "playing", dir: "desc" };
type Filters = typeof DEFAULTS;
const FILTER_KEYS = ["q", "tier", "like", "age", "upd", "fmt", "genre", "creator"] as const;
const SORTS: [SortKey, string][] = [["playing", "Players"], ["delta", "Change"], ["revenue", "Est. revenue"], ["earned", "All earned"], ["vday", "Visits per day"], ["visits", "Total visits"], ["peak", "Highest peak"], ["rating", "Rating"], ["updated", "Last update"], ["age", "Release date"], ["name", "Name"]];
/** Le colonne che su schermi stretti spariscono. Quella scelta per l'ordine resta sempre, al posto della variazione, e le due più larghe prendono anche il posto dei giocatori. */
const HIDE: Partial<Record<SortKey, string>> = { revenue: "hidden sm:table-cell", earned: "hidden xl:table-cell", vday: "hidden lg:table-cell", visits: "hidden 2xl:table-cell", peak: "hidden xl:table-cell", rating: "hidden md:table-cell", updated: "hidden 2xl:table-cell", age: "hidden 2xl:table-cell" };
const colClass = (k: SortKey, sort: string) => (k === sort ? "" : (k === "delta" && sort in HIDE) || (k === "playing" && (sort === "revenue" || sort === "earned" || sort === "vday")) ? "hidden sm:table-cell" : k === "vday" && sort === "earned" ? "hidden xl:table-cell" : HIDE[k] ?? "");
const STATE = { dormant: "Empty for 7 days", dead: "Abandoned", zero: "", live: "", unknown: "Waiting" } as const;

/** I filtri vivono nell'indirizzo della pagina: ogni vista si può salvare o condividere. */
export function Games() {
  const params = useSearchParams();
  const f = useMemo(() => {
    const v = Object.fromEntries(Object.entries(DEFAULTS).map(([k, d]) => [k, params.get(k) ?? d])) as Filters;
    if (!TIMEFRAMES.includes(v.tf as Timeframe)) v.tf = "24h";
    return v;
  }, [params]);
  const set = (patch: Partial<Filters>) => {
    const p = new URLSearchParams(Object.entries({ ...f, ...patch }).filter(([k, v]) => v !== DEFAULTS[k as keyof Filters]));
    window.history.replaceState(null, "", p.size ? `/games?${p}` : "/games");
  };
  const query = new URLSearchParams(f).toString();
  const list = useInfiniteQuery({
    queryKey: ["explorer", query], initialPageParam: 0, placeholderData: keepPreviousData, refetchInterval: 60_000,
    queryFn: ({ pageParam }) => api<ExplorerPage>(`/api/explorer?${query}&offset=${pageParam}`), getNextPageParam: (p) => p.nextOffset,
  });
  const loaded = useMemo(() => { const seen = new Set<number>(); return (list.data?.pages ?? []).flatMap((p) => p.rows).filter((r) => !seen.has(r.id) && seen.add(r.id)); }, [list.data]);
  // La chiave cambia solo quando cambia l'ordine: un tick che non sposta nessuno non ridisegna la tabella.
  const order = useLive((s) => (f.sort === "playing" ? orderByPlayers(loaded, s.ticks, f.dir).join() : ""));
  const rows = useMemo(() => { if (!order) return loaded; const byId = new Map(loaded.map((r) => [r.id, r])); return order.split(",").flatMap((id) => byId.get(Number(id)) ?? []); }, [loaded, order]);
  const total = list.data?.pages[0]?.total ?? 0, filtered = FILTER_KEYS.some((k) => f[k] !== DEFAULTS[k]);
  const sortBy = (sort: SortKey) => { sound.play("click"); set(f.sort === sort ? { dir: f.dir === "desc" ? "asc" : "desc" } : { sort, dir: sort === "name" ? "asc" : "desc" }); };
  const th = { f, on: sortBy };
  return (
    <main className="px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">{f.creator && rows[0]?.creator ? `Games by ${rows[0].creator}` : "Games"}</h1>
      <Tiers tier={f.tier} onPick={(tier) => { sound.play("click"); set({ tier }); }} />
      <Filters f={f} set={set} />
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <p role="status" className="num text-soft">{list.isPending ? "Loading games" : `${fmtInt(total)} ${total === 1 ? "game" : "games"}`}{filtered && <button type="button" className="ml-3 underline underline-offset-3 hover:text-ink" onClick={() => set(Object.fromEntries(FILTER_KEYS.map((k) => [k, DEFAULTS[k]])))}>Clear filters</button>}</p>
        <div className="flex flex-wrap items-center gap-2"><a href={`/api/export?${query}`} download onClick={() => sound.play("select")} className="ctl inline-flex items-center gap-2" title="Up to 5,000 rows, with the current filters"><Download className="size-4" aria-hidden="true" />Export CSV</a>
        <div className="seg" role="group" aria-label="Change period">{TIMEFRAMES.map((t, i) => <button key={t} type="button" aria-pressed={f.tf === t} onClick={() => { sound.play("step", i); set({ tf: t }); }}>{t === "ALL" ? "All" : t}</button>)}</div></div>
      </div>
      {f.tf !== "24h" && rows.length > 0 && rows.every((r) => r.delta === null) && <p className="mb-3 text-[13px] text-soft">{f.tf === "ALL" ? "The change since the first reading" : `The change over ${f.tf}`} is not known yet for these games: Undertick needs to collect more readings first.</p>}
      {list.isError ? <LoadError what="The list" error={list.error} retry={() => void list.refetch()} />
        : !list.isPending && !rows.length ? <Empty q={f.q} />
        : (
          <div className="panel overflow-hidden">
            <table className={`data transition-opacity ${list.isPlaceholderData ? "opacity-60" : ""}`}>
              <thead><tr>
                <th className="hidden w-10 text-right !pr-0 sm:table-cell">#</th><th className="w-9 !px-0"><span className="sr-only">Watch</span></th><Th k="name" {...th} left>Game</Th><Th k="playing" {...th} className={colClass("playing", f.sort)}>Players</Th><Th k="delta" {...th} className={colClass("delta", f.sort)}>{f.tf === "ALL" ? "All time" : f.tf}</Th>
                <th className="hidden text-left md:table-cell">Trend</th><Th k="revenue" {...th} className={colClass("revenue", f.sort)}>Est. revenue per day</Th><Th k="earned" {...th} className={colClass("earned", f.sort)}>Est. all earned</Th><Th k="vday" {...th} className={colClass("vday", f.sort)}>Visits per day</Th>
                <Th k="visits" {...th} className={colClass("visits", f.sort)}>Total visits</Th><Th k="peak" {...th} className={colClass("peak", f.sort)}>Peak</Th><Th k="rating" {...th} className={colClass("rating", f.sort)}>Likes</Th><Th k="updated" {...th} className={colClass("updated", f.sort)}>Updated</Th><Th k="age" {...th} className={colClass("age", f.sort)}>Released</Th>
              </tr></thead>
              <tbody>
                {rows.map((r, i) => <Row key={r.id} r={r} n={i + 1} sort={f.sort} />)}
                {list.isPending && Array.from({ length: 14 }, (_, i) => <tr key={i}><td colSpan={14}><span className="skeleton block h-9" /></td></tr>)}
              </tbody>
            </table>
          </div>
        )}
      {rows.some((r) => r.deltaFrom) && f.tf === "24h" && <p className="mt-2 text-[13px] text-soft">* Change since the first available reading, because 24 hours have not passed yet.</p>}
      {f.sort === "earned" && rows.length > 0 && <p className="mt-2 text-[13px] text-soft">All earned is our estimate of what the creator has received since the game was released. Open a game to see how we get there.</p>}
      {f.sort === "rating" && rows.length > 0 && <p className="mt-2 text-[13px] text-soft">The number of votes counts too: a game with few votes ranks below one with the same likes and many votes.</p>}
      {list.hasNextPage && <button type="button" className="ctl mt-3 w-full" disabled={list.isFetchingNextPage} onClick={() => { sound.play("click"); void list.fetchNextPage(); }}>{list.isFetchingNextPage ? "Loading" : "Show 50 more"}</button>}
    </main>
  );
}

function Tiers({ tier, onPick }: { tier: string; onPick: (t: string) => void }) {
  const { data: o } = useOverview();
  const items: [string, string, number | undefined][] = [["all", "All", o?.games], ["high", "10,000+", o?.tiers.high.games], ["mid", "1,000–9,999", o?.tiers.mid.games], ["low", "1–999", o?.tiers.low.games], ["zero", "Empty", o?.tiers.zero.games], ["dormant", "Empty for 7 days", o?.dormant], ["dead", "Abandoned", o?.dead]];
  // Fasce aperte dalla panoramica: si mostrano solo quando sono scelte, così si vede quale filtro è attivo.
  if (o && tier === "live") items.splice(1, 0, ["live", "With players", o.tiers.low.games + o.tiers.mid.games + o.tiers.high.games]);
  if (o && tier === "big") items.splice(1, 0, ["big", "1,000+", o.tiers.mid.games + o.tiers.high.games]);
  return (
    <div role="group" aria-label="Player range" className="mt-4 flex gap-6 overflow-x-auto border-b border-line">
      {items.map(([k, label, n]) => (
        <button key={k} type="button" aria-pressed={tier === k} onClick={() => onPick(k)} title={k === "dormant" ? "No players seen for at least 7 days" : k === "dead" ? "No players for 30 days and no update for 180" : undefined}
          className="-mb-px min-h-11 shrink-0 whitespace-nowrap border-b-2 border-transparent text-soft transition-colors hover:text-ink aria-pressed:border-accent aria-pressed:text-ink">{label} <span className="num ml-1 text-[13px] text-soft">{n === undefined ? "" : fmtInt(n)}</span></button>
      ))}
    </div>
  );
}

function Filters({ f, set }: { f: Filters; set: (p: Partial<Filters>) => void }) {
  const { data } = useOverview();
  const [q, setQ] = useState(f.q);
  useEffect(() => setQ(f.q), [f.q]);
  useEffect(() => { if (q === f.q) return; const t = setTimeout(() => set({ q }), 250); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = (k: keyof Filters, label: string, opts: [string, string][], cls = "") => (
    <select aria-label={label} className={`ctl w-full sm:w-auto sm:max-w-52 xl:min-w-0 ${cls}`} value={f[k]} onChange={(e) => { sound.play("click"); set({ [k]: e.target.value }); }}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
  );
  return (
    <div className="mt-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap xl:flex-nowrap">
      <input type="search" className="ctl col-span-2 w-full sm:w-72 xl:min-w-48" placeholder="Name, creator or ID" aria-label="Filter by name, creator or ID" value={q} maxLength={80} onChange={(e) => setQ(e.target.value)} />
      {sel("genre", "Genre", [["", "All genres"], ...(data?.genres ?? []).map((g) => [g.name, g.name] as [string, string])])}
      {sel("like", "Rating", [["0", "Any rating"], ["60", "Likes over 60%"], ["80", "Likes over 80%"], ["90", "Likes over 90%"]])}
      {sel("age", "Game age", [["any", "Any age"], ["new", "Released in the last 30 days"], ["30d", "1 month to 1 year"], ["1y", "1 to 3 years"], ["old", "Over 3 years"]])}
      {sel("upd", "Last update", [["any", "Any update"], ["7d", "Updated in the last 7 days"], ["30d", "Updated in the last 30 days"], ["90d", "Updated in the last 90 days"], ["stale", "No update for 180 days"]])}
      {sel("fmt", "Server size", [["any", "Any server size"], ["s", "Servers up to 10"], ["m", "Servers of 11 to 30"], ["l", "Servers over 30"]])}
      {sel("sort", "Sort by", SORTS.map(([k, l]) => [k, `Sort: ${l}`]), "sm:hidden")}
    </div>
  );
}

function Th({ k, f, on, left, className = "", children }: { k: SortKey; f: Filters; on: (k: SortKey) => void; left?: boolean; className?: string; children: React.ReactNode }) {
  const active = f.sort === k;
  return (
    <th aria-sort={active ? (f.dir === "asc" ? "ascending" : "descending") : "none"} className={`${left ? "text-left" : "text-right"} ${className}`}>
      <button type="button" onClick={() => on(k)} className={`min-h-8 hover:text-ink ${active ? "text-ink" : ""}`}>{children}{active ? (f.dir === "asc" ? " ↑" : " ↓") : ""}</button>
    </th>
  );
}

const Row = memo(function Row({ r, n, sort }: { r: ExplorerRow; n: number; sort: string }) {
  return (
    <tr className="relative">
      <td className="num hidden !pr-0 text-right text-soft sm:table-cell">{n}</td>
      <td className="!px-0 text-center"><StarButton g={r} /></td><td className="w-full max-w-0"><GameName g={r} note={r.playing ? "" : STATE[r.activity]} /></td>
      <td className={`text-right text-[15px] font-semibold ${colClass("playing", sort)}`}><Playing g={r} /></td>
      <td className={`text-right ${colClass("delta", sort)}`}><Delta v={r.delta} from={r.deltaFrom} /></td>
      <td className="hidden md:table-cell"><Spark data={r.spark} /></td>
      <td className={`text-right ${colClass("revenue", sort)}`}><Revenue rev={r.rev} /></td>
      <td className={`text-right ${colClass("earned", sort)}`}><Earned g={r} /></td>
      <td className={`num text-right ${colClass("vday", sort)}`}>{fmtCompact(r.visitsDay)}</td>
      <td className={`num text-right ${colClass("visits", sort)}`}>{fmtCompact(r.visits)}</td>
      <td className={`num text-right ${colClass("peak", sort)}`} title={r.peak ? (r.record ? `${r.record.atLeast ? "At least " : ""}${fmtInt(r.peak)}, ${fmtPeriod(r.record.since, r.record.until)}, ${r.record.source}` : `${fmtInt(r.peak)}, highest read by Undertick`) : undefined}>{fmtCompact(r.peak)}{r.record?.atLeast ? "+" : ""}</td>
      <td className={`num text-right ${colClass("rating", sort)}`}>{r.like === null ? "–" : `${Math.round(r.like)}%`}</td>
      <td className={`num whitespace-nowrap text-right text-soft ${colClass("updated", sort)}`}>{fmtAge(r.updatedAt)}</td>
      <td className={`num whitespace-nowrap text-right text-soft ${colClass("age", sort)}`}>{fmtAge(r.createdAt)}</td>
    </tr>
  );
});

function Empty({ q }: { q: string }) {
  const qc = useQueryClient(), router = useRouter();
  const [state, setState] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });
  useEffect(() => setState({ busy: false, msg: null }), [q]);
  const search = async () => {
    setState({ busy: true, msg: null });
    try {
      const r = await api<{ found: number; ids: number[] }>("/api/track", { method: "POST", body: { input: q } });
      if (r.ids.length === 1) { sound.play("select"); return router.push(`/games/${r.ids[0]}`); }
      setState({ busy: false, msg: r.found ? "Found on Roblox and added to the catalog, but the names do not contain your text. Try other words." : "Roblox has no results for this search either." });
      if (r.found) { sound.play("select"); await qc.invalidateQueries(); }
    } catch (e) { setState({ busy: false, msg: (e as Error).message }); }
  };
  return (
    <div className="panel p-6">
      <b className="block text-[17px] font-semibold">{q ? `No game in the catalog for “${q}”` : "No game matches these filters"}</b>
      <p className="mt-1 max-w-xl text-soft">{q ? "We can look for it on Roblox. You can also paste the link of the game page: it joins the catalog and tracking starts right away." : "Remove a filter to see more."}</p>
      {q.trim().length >= 2 && <button type="button" className="ctl primary mt-4" disabled={state.busy} onClick={() => void search()}>{state.busy ? "Searching Roblox" : "Search Roblox"}</button>}
      {state.msg && <p role="alert" className="mt-3">{state.msg}</p>}
    </div>
  );
}
