"use client";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAgo, fmtCompact, fmtDate, fmtInt, fmtRate } from "@/lib/format";
import { useLive } from "@/lib/live-store";
import { basket, purchaseRate } from "@/lib/revenue";
import { sound } from "@/lib/sound";
import type { ExplorerRow, GameItems, ItemChange, ShopItem } from "@/lib/types";
import type { OfficialSales } from "@/server/opencloud/sales";
import { LoadError } from "./bits";

const Plot = dynamic(() => import("./plot").then((m) => m.Plot), { ssr: false, loading: () => <div className="h-[240px]" /> });
const KIND: Record<ShopItem["kind"], string> = { pass: "Game pass", product: "Item" };
const robux = (v: number) => `${fmtInt(v)} Robux`;

/** Acquisti stimati per giocatore connesso e per ora, coerenti con la revenue mostrata nella stessa pagina. */
export const rateOf = (g: ExplorerRow) => purchaseRate(g.rev, g.passMedian, g.avg24 ?? g.playing);

export function SalesNow({ g }: { g: ExplorerRow }) {
  const tick = useLive((s) => s.ticks[g.id]), rate = rateOf(g);
  const fresh = tick && (!g.lastSyncAt || tick.at > Date.parse(g.lastSyncAt)), playing = fresh ? tick.playing : g.playing;
  if (!rate || playing === null) return <p className="mt-4 text-soft">{g.playing === 0 ? "Nobody is in the game right now, so we do not estimate purchases." : "The estimate arrives with the next reading of the game."}</p>;
  const n = rate.mid * playing, each = basket(g.passMedian);
  return (
    <div className="mt-4 flex flex-wrap items-baseline gap-x-8 gap-y-2">
      <p className="num"><b className="text-[28px] font-semibold tracking-tight">{fmtRate(n)}</b> <span className="text-soft">estimated purchases per hour, right now</span></p>
      <p className="num text-soft">between {fmtRate(rate.low * playing)} and {fmtRate(rate.high * playing)}</p>
      <p className="num text-soft">about {fmtCompact(n * each)} Robux per hour</p>
    </div>
  );
}

type Filter = "all" | ShopItem["kind"];
const FILTERS: [Filter, string][] = [["all", "All"], ["pass", "Game passes"], ["product", "Items"]];

export function Shop({ g }: { g: ExplorerRow }) {
  const d = useQuery({ queryKey: ["items", g.id], queryFn: () => api<GameItems>(`/api/games/${g.id}/items`), refetchInterval: 10 * 60_000, staleTime: 60_000 });
  const [kind, setKind] = useState<Filter>("all"), [newest, setNewest] = useState(false), [q, setQ] = useState(""), [show, setShow] = useState(12);
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase(), list = (d.data?.items ?? []).filter((i) => (kind === "all" || i.kind === kind) && (!t || i.name.toLowerCase().includes(t)));
    return newest ? [...list].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")) : list;
  }, [d.data, kind, newest, q]);
  if (d.isError) return <LoadError what="The item list" error={d.error} retry={() => void d.refetch()} />;
  if (!d.data) return <section className="panel min-h-64 p-5 text-soft" aria-busy="true">Reading what this game sells from Roblox</section>;
  const { items, changes, at, since, failed } = d.data;
  if (!at) return <section className="panel p-5"><h2 className="text-[16px] font-semibold">On sale in this game</h2><p className="mt-2 text-soft">Roblox did not respond. <button type="button" className="underline" onClick={() => void d.refetch()}>Try again</button></p></section>;
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-[16px] font-semibold">On sale in this game</h2>
          <div className="seg" role="group" aria-label="Type">{FILTERS.map(([k, l], i) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { sound.play("step", i); setKind(k); setShow(12); }}>{l} <span className="num text-soft">{fmtInt(k === "all" ? items.length : items.filter((i) => i.kind === k).length)}</span></button>)}</div></div>
        {!items.length ? <p className="mt-3 text-soft">This game has no passes or items on sale.</p> : <>
          <div className="mt-3 flex flex-wrap gap-2"><input type="search" className="ctl min-w-0 flex-1 basis-48" placeholder="Find an item" aria-label="Find an item on sale" value={q} maxLength={60} onChange={(e) => { setQ(e.target.value); setShow(12); }} />
            <button type="button" className="ctl" aria-pressed={newest} onClick={() => { sound.play("click"); setNewest(!newest); }}>Newest first</button></div>
          {rows.length ? <table className="data mt-2"><thead><tr><th className="!pl-0 text-left">Item</th><th className="hidden text-left sm:table-cell">Type</th><th className="hidden text-right sm:table-cell">Created</th><th className="!pr-0 text-right">Price</th></tr></thead>
            <tbody>{rows.slice(0, show).map((i) => <tr key={`${i.kind}${i.id}`}><td className="w-full max-w-0 truncate !pl-0" title={i.name}>{i.name}</td><td className="hidden whitespace-nowrap text-soft sm:table-cell">{KIND[i.kind]}</td><td className="num hidden whitespace-nowrap text-right text-soft sm:table-cell">{i.createdAt ? fmtDate(i.createdAt) : "–"}</td><td className="num whitespace-nowrap !pr-0 text-right font-medium">{robux(i.price)}</td></tr>)}</tbody></table>
            : <p className="mt-4 text-soft">No item matches these filters.</p>}
          {rows.length > show && <button type="button" className="ctl mt-3" onClick={() => setShow(show + 50)}>Show {Math.min(50, rows.length - show)} more</button>}
        </>}
        <p className="mt-3 text-[13px] text-soft">Real prices, read {fmtAgo(at)}{failed && ". The last refresh failed, we will try again soon"}. Only the creator can see how many times each item sells.</p>
      </section>
      <section className="panel p-5"><h2 className="text-[16px] font-semibold">New items and price changes</h2>
        {changes.length ? <ul className="mt-2 max-h-[460px] overflow-y-auto">{changes.map((c) => <li key={`${c.at}${c.kind}${c.id}`} className="flex gap-3 border-t border-line py-2 first:border-0"><span className="min-w-0 flex-1"><span className="block truncate" title={c.name}>{c.name}</span><span className="num text-[13px] text-soft">{describe(c)}</span></span><span className="num whitespace-nowrap text-[13px] text-soft">{fmtAgo(c.at)}</span></li>)}</ul>
          : <p className="mt-2 text-soft">No changes since we started following this list, {fmtAgo(since)}. New items, removed items and new prices will appear here.</p>}
      </section>
    </div>
  );
}
const describe = (c: ItemChange) => c.change === "new" ? `put on sale for ${robux(c.now!)}` : c.change === "gone" ? `removed, it cost ${robux(c.old!)}` : `from ${fmtInt(c.old)} to ${robux(c.now!)}`;

/** Vendite vere di un gioco collegato con la chiave Open Cloud. */
export function RealSales({ id, name }: { id: number; name: string }) {
  const d = useQuery({ queryKey: ["mine", id, "sales"], queryFn: () => api<OfficialSales>(`/api/my/games/${id}/sales`), refetchInterval: 5 * 60_000, staleTime: 60_000 });
  const lines = useMemo(() => [{ key: "real", name: "Robux spent", color: "#3a9fd4", data: (d.data?.hours ?? []).map((h) => [Date.parse(h.t), h.v] as [number, number]) }], [d.data]);
  if (d.isError) return <LoadError what="The real sales" error={d.error} retry={() => void d.refetch()} />;
  if (!d.data) return <section className="panel min-h-64 p-5 text-soft" aria-busy="true">Reading real sales from Roblox</section>;
  const { hours, products, note, fetchedAt } = d.data, from = Date.parse(fetchedAt) - 86_400_000;
  const day = hours.filter((h) => Date.parse(h.t) >= from).reduce((a, h) => a + h.v, 0), top = products[0]?.robux ?? 1;
  return (
    <section className="panel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-[16px] font-semibold">Real sales of your game</h2><span className="text-[13px] text-soft">Open Cloud, read {fmtAgo(fetchedAt)}</span></div>
      {!hours.length ? <p className="mt-2 text-soft">Roblox reports no purchases in the last 48 hours.</p> : <>
        <p className="num mt-3"><b className="text-[28px] font-semibold tracking-tight">{robux(day)}</b> <span className="text-soft">spent by players in the last 24 hours</span></p>
        <Plot lines={lines} height={240} live label={`Robux spent per hour in ${name}, last 48 hours`} />
        <p className="mt-1 text-[13px] text-soft">Robux spent per hour. The last hour is still in progress.</p></>}
      {products.length > 0 && <table className="data mt-4"><caption className="pb-2 text-left font-medium">By item, last 24 hours</caption><tbody>{products.map((p) => <tr key={p.key}><td className="w-full max-w-0 !pl-0"><span className="block truncate" title={p.name}>{p.name}</span><span className="mt-1 block h-1 rounded bg-raise"><span className="block h-full rounded bg-[#3a9fd4]" style={{ width: `${(p.robux / top) * 100}%` }} /></span></td><td className="num whitespace-nowrap !pr-0 text-right font-medium">{robux(p.robux)}</td></tr>)}</tbody></table>}
      {note && <p className="mt-3 text-[13px] text-soft">The breakdown by item is not available: {note}</p>}
    </section>
  );
}
