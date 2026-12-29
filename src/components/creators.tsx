"use client";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import { creatorHref } from "@/lib/studio";
import type { CreatorPage } from "@/lib/types";
import { GameIcon, LoadError, Revenue } from "./bits";

const SORTS = [["playing", "Players"], ["revenue", "Est. revenue"], ["visits", "Visits"], ["games", "Games"]] as const;

export function Creators() {
  const params = useSearchParams(), sort = SORTS.find(([k]) => k === params.get("sort"))?.[0] ?? "playing", q = params.get("q") ?? "";
  const [text, setText] = useState(q);
  const set = (patch: { q?: string; sort?: string }) => {
    const p = new URLSearchParams(Object.entries({ q, sort, ...patch }).filter(([k, v]) => v && !(k === "sort" && v === "playing")));
    window.history.replaceState(null, "", p.size ? `/creators?${p}` : "/creators");
  };
  useEffect(() => { if (text.trim() === q) return; const t = setTimeout(() => set({ q: text.trim() }), 250); return () => clearTimeout(t); }, [text]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useInfiniteQuery({
    queryKey: ["creators", sort, q], initialPageParam: 0, placeholderData: keepPreviousData, refetchInterval: 120_000,
    queryFn: ({ pageParam }) => api<CreatorPage>(`/api/creators?sort=${sort}&q=${encodeURIComponent(q)}&offset=${pageParam}`), getNextPageParam: (p) => p.nextOffset,
  });
  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [], total = list.data?.pages[0]?.total ?? 0;
  const max = rows[0]?.playing || 1;
  return (
    <main className="px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">Creators</h1>
      <p className="mt-1 text-soft">Studios and developers ranked by all their games in the catalog. Open one to see everything it has made.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3"><input type="search" className="ctl w-full sm:w-72" placeholder="Creator name" aria-label="Search creators" value={text} maxLength={80} onChange={(e) => setText(e.target.value)} />
        <div className="seg" role="group" aria-label="Rank by">{SORTS.map(([k, l], i) => <button key={k} type="button" aria-pressed={sort === k} onClick={() => { sound.play("step", i); set({ sort: k }); }}>{l}</button>)}</div>
        <p role="status" className="num text-soft sm:ml-auto">{list.isPending ? "Loading" : `${fmtInt(total)} creators`}</p></div>
      {list.isError ? <div className="mt-4"><LoadError what="The creator list" error={list.error} retry={() => void list.refetch()} /></div> : !list.isPending && !rows.length ? <p className="panel mt-4 p-6 text-soft">No creator matches “{q}”.</p> : (
        <div className="panel mt-4 overflow-hidden"><table className={`data transition-opacity ${list.isPlaceholderData ? "opacity-60" : ""}`}>
          <thead><tr><th className="w-10 !pr-0 text-right">#</th><th className="text-left">Creator</th><th className="text-right">Players</th><th className="hidden text-right sm:table-cell">Est. revenue per day</th><th className="hidden text-right lg:table-cell">Visits per day</th><th className="text-right">Games</th></tr></thead>
          <tbody>{rows.map((c, i) => (
            <tr key={`${c.type}${c.id}`} className="relative"><td className="num !pr-0 text-right text-soft">{i + 1}</td>
              <td className="w-full max-w-0"><div className="flex items-center gap-3"><GameIcon g={c.top} /><div className="min-w-0"><Link href={creatorHref(c)} onClick={() => sound.play("click")} className="block font-medium wrap-break-word after:absolute after:inset-0 max-sm:line-clamp-2 sm:truncate">{c.name}</Link><span className="block truncate text-[13px] text-soft"><span className="max-sm:hidden">{c.type === "Group" ? "Group" : "User"}, top game </span>{c.top.name}</span></div></div></td>
              <td className="num text-right text-[15px] font-semibold">{fmtInt(c.playing)}{sort === "playing" && <span aria-hidden="true" className="mt-1 ml-auto block h-[3px] w-24 rounded bg-raise"><span className="block h-full rounded bg-[#3a9fd4]" style={{ width: `${Math.max(2, (c.playing / max) * 100)}%` }} /></span>}</td>
              <td className="hidden text-right sm:table-cell"><Revenue rev={{ ...c.rev, basis: 0, factor: null }} plain /></td><td className="num hidden text-right lg:table-cell">{fmtCompact(c.visitsDay)}</td><td className="num text-right">{fmtInt(c.games)}</td></tr>))}
            {list.isPending && Array.from({ length: 12 }, (_, i) => <tr key={i}><td colSpan={6}><span className="skeleton block h-9" /></td></tr>)}</tbody></table></div>)}
      {list.hasNextPage && <button type="button" className="ctl mt-3 w-full" disabled={list.isFetchingNextPage} onClick={() => { sound.play("click"); void list.fetchNextPage(); }}>{list.isFetchingNextPage ? "Loading" : "Show 50 more"}</button>}
    </main>
  );
}
