"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAgo, fmtCompact, fmtInt, fmtUsd } from "@/lib/format";
import { sound } from "@/lib/sound";
import type { ActivityRow, ExplorerRow } from "@/lib/types";
import { THRESHOLDS, useWatch } from "@/lib/watch";
import { Delta, GameName, LoadError, Playing, Revenue, Spark } from "./bits";
import { Count, StarButton } from "./fx";

const robux = (v: ActivityRow["to"]) => `${fmtInt(Number(v))} Robux`;
const TEXT: Record<ActivityRow["kind"], (a: ActivityRow) => string> = {
  update: () => "published an update", breakout: (a) => `is breaking out, ${fmtInt(Number(a.to))} players`, rename: (a) => `was renamed, before it was “${a.from}”`,
  new: (a) => `now sells ${a.item} for ${robux(a.to)}`, price: (a) => `changed ${a.item} from ${fmtInt(Number(a.from))} to ${robux(a.to)}`, gone: (a) => `stopped selling ${a.item}`,
};

export function Watchlist() {
  const { games, ready, threshold, desktop, alerts, patch } = useWatch(), [note, setNote] = useState<string | null>(null);
  const ids = Object.keys(games).sort().join(","), on = ids.length > 0;
  const rows = useQuery({ queryKey: ["rows", ids], enabled: on, placeholderData: keepPreviousData, refetchInterval: 60_000, queryFn: () => api<{ rows: ExplorerRow[] }>(`/api/rows?ids=${ids}`) });
  const act = useQuery({ queryKey: ["activity", ids], enabled: on, placeholderData: keepPreviousData, refetchInterval: 60_000, queryFn: () => api<{ rows: ActivityRow[] }>(`/api/activity?ids=${ids}`) });
  const list = (rows.data?.rows ?? []).filter((r) => games[r.id]);
  const notify = async () => {
    sound.play("click"); setNote(null);
    if (desktop) return patch({ desktop: false });
    if (typeof Notification === "undefined") return setNote("This browser does not support desktop notifications.");
    if ((await Notification.requestPermission()) === "granted") patch({ desktop: true }); else setNote("Your browser is blocking notifications for this site. Allow them in the site settings, then try again.");
  };
  if (!ready) return <main className="min-h-[60vh]" aria-busy="true" />;
  if (!on) return (
    <main className="px-4 py-6 lg:px-7"><h1 className="text-[24px] font-semibold tracking-tight">Watchlist</h1>
      <section className="panel mt-5 p-6"><h2 className="text-[17px] font-semibold">Follow the games you care about</h2><p className="mt-1 max-w-xl text-soft">Press the star next to any game. You will see them together here and get an alert when their players move sharply.</p><Link href="/games" className="ctl primary mt-4 inline-flex items-center">Browse games</Link></section></main>
  );
  const sum = (f: (r: ExplorerRow) => number | null | undefined) => list.reduce((a, r) => a + (f(r) ?? 0), 0);
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <h1 className="text-[24px] font-semibold tracking-tight">Watchlist</h1>
      <dl className="panel grid grid-cols-2 gap-px overflow-hidden !bg-line md:grid-cols-4">{([["Games", list.length, fmtInt], ["Players now", sum((r) => r.playing), fmtInt], ["Est. revenue per day", sum((r) => r.rev?.mid), fmtUsd], ["Visits per day", sum((r) => r.visitsDay), fmtCompact]] as const).map(([k, v, f]) => <div key={k} className="bg-panel p-4"><dt className="text-[13px] text-soft">{k}</dt><dd className="num mt-1 text-[24px] font-semibold tracking-tight"><Count value={v} format={(x) => f(x)} /></dd></div>)}</dl>
      {rows.isError ? <LoadError what="The watchlist" error={rows.error} retry={() => void rows.refetch()} /> : <div className="panel overflow-hidden"><table className="data"><thead><tr><th className="w-10"><span className="sr-only">Watch</span></th><th className="text-left">Game</th><th className="text-right">Players</th><th className="text-right">24h</th><th className="hidden text-left md:table-cell">Trend</th><th className="hidden text-right sm:table-cell">Est. revenue per day</th></tr></thead>
        <tbody>{list.map((r) => <tr key={r.id} className="relative"><td className="!pr-0"><StarButton g={r} /></td><td className="w-full max-w-0"><GameName g={r} /></td><td className="text-right text-[15px] font-semibold"><Playing g={r} /></td><td className="text-right"><Delta v={r.delta} from={r.deltaFrom} /></td><td className="hidden md:table-cell"><Spark data={r.spark} /></td><td className="hidden text-right sm:table-cell"><Revenue rev={r.rev} /></td></tr>)}</tbody></table></div>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <section className="panel p-5"><h2 className="text-[16px] font-semibold">Player alerts</h2>
          <div className="mt-3 flex flex-wrap items-center gap-3"><span className="text-soft">Alert me when players move by</span><div className="seg" role="group" aria-label="Alert threshold">{THRESHOLDS.map((t, i) => <button key={t} type="button" aria-pressed={threshold === t} onClick={() => { sound.play("step", i); patch({ threshold: t }); }}>{t}%</button>)}</div>
            <button type="button" className="ctl" aria-pressed={desktop} onClick={() => void notify()}>Desktop notifications {desktop ? "on" : "off"}</button></div>
          {note && <p role="alert" className="mt-2 text-warn">{note}</p>}
          {alerts.length ? <ul className="mt-3 max-h-80 overflow-y-auto">{alerts.map((a) => <li key={a.key} className="border-t border-line py-2 first:border-0"><Link href={`/games/${a.id}`} className="flex gap-3 hover:text-accent"><span className="min-w-0 flex-1"><b className="block truncate font-medium">{a.name}</b><span className="num text-[13px] text-soft">{a.text}</span></span><span className="num text-[13px] text-soft">{fmtAgo(new Date(a.at).toISOString())}</span></Link></li>)}</ul>
            : <p className="mt-3 text-soft">No alerts yet. They work while Undertick is open in a tab.</p>}</section>
        <section className="panel p-5"><h2 className="text-[16px] font-semibold">Activity in the last 14 days</h2>
          {act.data?.rows.length ? <ul className="mt-2 max-h-96 overflow-y-auto">{act.data.rows.map((a, i) => <li key={i} className="flex gap-3 border-t border-line py-2 first:border-0"><p className="min-w-0 flex-1 break-words"><Link href={`/games/${a.id}`} className="font-medium hover:text-accent">{a.game}</Link> <span className="text-soft">{TEXT[a.kind](a)}</span></p><span className="num whitespace-nowrap text-[13px] text-soft">{fmtAgo(a.at)}</span></li>)}</ul>
            : <p className="mt-2 text-soft">Updates, name changes, new items and price changes will appear here as they happen.</p>}</section>
      </div>
    </main>
  );
}
