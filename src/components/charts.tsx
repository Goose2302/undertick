"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAgo, fmtCompact, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import type { ChartList } from "@/lib/types";
import { StarButton } from "./fx";
import { Delta, GameName, LoadError, Playing, Revenue, Spark } from "./bits";

const NOTE: Record<string, string> = {
  "top-earning": "The real Roblox order by Robux spent in the last 7 days, on all devices. Roblox does not publish the amounts: our estimates come from this order and from what Roblox says its top creators earn.",
  "top-playing-now": "The games with the most players according to Roblox.",
};
/** Top Earning ha quasi 500 giochi: si parte dai primi, il resto arriva a richiesta. */
const SHOWN = 50, MOST = 1000;
export function Charts() {
  const [full, setFull] = useState<string | null>(null);
  const lists = useQuery({ queryKey: ["charts"], queryFn: () => api<{ lists: { id: string; name: string }[] }>("/api/charts"), refetchInterval: (q) => (q.state.data?.lists.length ? false : 5000) });
  const all = lists.data?.lists ?? [], first = all.find((l) => l.id === "top-earning") ?? all[0];
  const id = useSearchParams().get("id") ?? first?.id;
  const limit = id && full === id ? MOST : SHOWN;
  const c = useQuery({ queryKey: ["chart", id, limit], enabled: !!id, placeholderData: keepPreviousData, refetchInterval: 60_000, queryFn: () => api<ChartList>(`/api/charts?id=${encodeURIComponent(id!)}&limit=${limit}`) });
  // Sul telefono le classifiche stanno in una riga che scorre: quella aperta deve vedersi. Si muove solo la riga, non la pagina.
  const nav = useRef<HTMLElement>(null), count = all.length;
  useEffect(() => { const box = nav.current, on = box?.querySelector<HTMLElement>("[aria-current]"); if (box && on) box.scrollLeft += on.getBoundingClientRect().left - box.getBoundingClientRect().left - (box.clientWidth - on.offsetWidth) / 2; }, [id, count]);
  return (
    <main className="px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">Roblox charts</h1>
      <p className="mt-1 text-soft">Positions from the Roblox Charts page, read every ten minutes.{c.data && ` Last read ${fmtAgo(c.data.at)}.`}</p>
      {lists.isError ? <div className="mt-5"><LoadError what="The list of charts" error={lists.error} retry={() => void lists.refetch()} /></div> : (
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav ref={nav} aria-label="Charts" className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-0.5">
            {all.map((l) => <Link key={l.id} href={`/charts?id=${encodeURIComponent(l.id)}`} scroll={false} onClick={() => sound.play("click")} aria-current={l.id === id ? "true" : undefined}
              className="flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-soft hover:bg-panel hover:text-ink aria-[current=true]:bg-raise aria-[current=true]:text-ink lg:whitespace-normal">{l.name}</Link>)}
            {!lists.isPending && !all.length && <p className="text-soft">They arrive with the first reading.</p>}
          </nav>
          <section className="min-w-0">
            {id && NOTE[id] && <p className="mb-3">{NOTE[id]}</p>}
            {c.isError ? <LoadError what="The chart" error={c.error} retry={() => void c.refetch()} /> : (
              <div className="panel overflow-hidden"><table className={`data transition-opacity ${c.isPlaceholderData ? "opacity-60" : ""}`}>
                <caption className="sr-only">{c.data?.name}</caption>
                <thead><tr><th className="w-10 text-right !pr-0">#</th><th className="w-9 !px-0"><span className="sr-only">Watch</span></th><th className="text-left">Game</th><th className="text-right">Players</th><th className="text-right">24h</th><th className="hidden text-left md:table-cell">Trend</th><th className="hidden text-right sm:table-cell">Est. revenue per day</th><th className="hidden text-right xl:table-cell">Visits per day</th><th className="hidden text-right md:table-cell">Likes</th></tr></thead>
                <tbody>{c.data?.rows.map((r) => (
                  <tr key={r.id} className="relative"><td className="num !pr-0 text-right font-semibold">{r.rank}</td><td className="!px-0 text-center"><StarButton g={r} /></td><td className="w-full max-w-0"><GameName g={r} /></td><td className="text-right text-[15px] font-semibold"><Playing g={r} /></td><td className="text-right"><Delta v={r.delta} from={r.deltaFrom} /></td>
                    <td className="hidden md:table-cell"><Spark data={r.spark} /></td><td className="hidden text-right sm:table-cell"><Revenue rev={r.rev} /></td><td className="num hidden text-right xl:table-cell">{fmtCompact(r.visitsDay)}</td><td className="num hidden text-right md:table-cell">{r.like === null ? "–" : `${Math.round(r.like)}%`}</td></tr>
                )) ?? Array.from({ length: 12 }, (_, i) => <tr key={i}><td colSpan={9}><span className="skeleton block h-9" /></td></tr>)}</tbody>
              </table>
                {c.data && c.data.id === id && c.data.total > SHOWN && <button type="button" className="w-full border-t border-line p-3 text-[13px] text-soft hover:text-ink" disabled={c.isPlaceholderData} onClick={() => { sound.play("open"); setFull(limit === MOST ? null : id); }}>{c.isPlaceholderData ? "Loading" : limit === MOST ? "Show fewer" : `Show all ${fmtInt(c.data.total)} games`}</button>}</div>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
