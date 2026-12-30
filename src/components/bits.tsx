"use client";
import Link from "next/link";
import { memo, useEffect, useState } from "react";
import { fmtAgo, fmtDate, fmtInt, fmtPct, fmtUsd } from "@/lib/format";
import { currentPlayers, useLive } from "@/lib/live-store";
import { BASIS_LABEL } from "@/lib/revenue";
import type { ExplorerRow } from "@/lib/types";

/** Tra −3% e +3% la variazione è normale oscillazione: resta grigia. */
export function Delta({ v, from }: { v: number | null; from?: string | null }) {
  if (v === null) return <span className="text-soft" title="Nothing to compare yet: no reading is old enough, or the game has fewer than 50 players">–</span>;
  const tone = v >= 3 ? "text-up bg-up/12" : v <= -3 ? "text-down bg-down/12" : "text-soft bg-raise";
  return <span className={`num inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[13px] font-medium ${tone}`} title={from ? `Compared with ${fmtAgo(from)}: there are not 24 hours of readings yet` : undefined}>{fmtPct(v)}{from && <span aria-hidden="true">*</span>}</span>;
}

let gid = 0;
export const Spark = memo(function Spark({ data, w = 104, h = 32 }: { data: (number | null)[]; w?: number; h?: number }) {
  const [id] = useState(() => `sp${++gid}`);
  const pts = data.map((v, i) => [i, v] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  if (pts.length < 3) return <span className="block text-[13px] text-soft" style={{ width: w }} title="Needs at least three readings">–</span>;
  const vs = pts.map((p) => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const x = (i: number) => 1 + (i / (data.length - 1)) * (w - 2), y = (v: number) => (hi === lo ? h / 2 : h - 3 - ((v - lo) / span) * (h - 6));
  const line = pts.map(([i, v], k) => `${k ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const change = (vs.at(-1)! / (vs[0] || 1) - 1) * 100;
  const color = change >= 3 ? "var(--color-up)" : change <= -3 ? "var(--color-down)" : "var(--color-soft)";
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" suppressHydrationWarning>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line}L${x(pts.at(-1)![0]).toFixed(1)} ${h}L${x(pts[0]![0]).toFixed(1)} ${h}Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
});

export function GameIcon({ g, size = 36 }: { g: Pick<ExplorerRow, "id" | "name" | "icon">; size?: number }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [g.icon]);
  const s = { width: size, height: size, borderRadius: size > 50 ? 14 : 8 };
  if (g.icon && !bad) return <img src={g.icon} alt="" style={s} loading="lazy" onError={() => setBad(true)} className="shrink-0 bg-raise" />;
  return <span aria-hidden="true" style={{ ...s, fontSize: size * 0.4 }} className="grid shrink-0 place-items-center bg-raise font-semibold text-soft">{g.name.match(/[\p{L}\p{N}]/u)?.[0]?.toUpperCase() ?? "?"}</span>;
}

export function GameName({ g, note }: { g: ExplorerRow; note?: string }) {
  return (
    <div className="flex items-center gap-3"><GameIcon g={g} />
      <div className="min-w-0"><Link href={`/games/${g.id}`} className="block font-medium wrap-break-word after:absolute after:inset-0 max-sm:line-clamp-2 sm:truncate">{g.name}</Link>
        <span className="block truncate text-[13px] text-soft">{note ? `${note} · ` : ""}{g.creator ?? "creator not read yet"}</span></div></div>
  );
}

/** Numero dei giocatori collegato al feed live: si colora per un attimo quando cambia. */
export function Playing({ g, className = "" }: { g: Pick<ExplorerRow, "id" | "playing" | "lastSyncAt">; className?: string }) {
  const tick = useLive((s) => s.ticks[g.id]);
  const now = currentPlayers(g, tick), fresh = tick && (!g.lastSyncAt || tick.at > Date.parse(g.lastSyncAt));
  const dir = tick?.dir ?? 0;
  return <span key={tick?.at} className={`num ${className} ${dir > 0 ? "animate-tick-up" : dir < 0 ? "animate-tick-down" : ""}`} title={`Read ${fmtAgo(fresh ? new Date(tick.at).toISOString() : g.lastSyncAt)}`}>{fmtInt(now)}</span>;
}

/** Stima centrale con il suo intervallo: il numero non compare mai da solo. */
export function Revenue({ rev, inline, plain }: { rev: ExplorerRow["rev"]; inline?: boolean; plain?: boolean }) {
  if (!rev) return <span className="text-soft" title="This game has not been read yet">–</span>;
  return (
    <span className="num whitespace-nowrap" title={plain ? "Estimate per day for the creator" : `Estimate per day for the creator, ${BASIS_LABEL[rev.basis]}`}>
      <span className="font-medium">{fmtUsd(rev.mid)}</span>
      {rev.high >= 1 && <span className={`text-[13px] font-normal text-soft ${inline ? "ml-2" : "block"}`}>{fmtUsd(rev.low)}–{fmtUsd(rev.high)}</span>}
    </span>
  );
}

/** Totale stimato dall'uscita, con il suo intervallo. */
export function Earned({ g }: { g: Pick<ExplorerRow, "earned" | "createdAt"> }) {
  if (!g.earned) return <span className="text-soft" title="This game has not been read yet">–</span>;
  return (
    <span className="num whitespace-nowrap" title={`Estimated total for the creator since ${g.createdAt ? fmtDate(g.createdAt) : "release"}`}>
      <span className="font-medium">{fmtUsd(g.earned.mid)}</span>
      {g.earned.high >= 1 && <span className="block text-[13px] font-normal text-soft">{fmtUsd(g.earned.low)}–{fmtUsd(g.earned.high)}</span>}
    </span>
  );
}

export const LoadError = ({ what, error, retry }: { what: string; error: Error; retry: () => void }) => (
  <p role="alert" className="panel p-5"><b className="font-semibold">{what} did not load.</b> {error.message}. <button type="button" className="underline" onClick={retry}>Try again</button></p>
);
