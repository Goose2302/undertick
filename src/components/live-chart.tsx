"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtInt, fmtPct } from "@/lib/format";
import { useLive } from "@/lib/live-store";
import { valueAt, view } from "@/lib/live-view";
import type { LiveLine } from "@/lib/types";
import { LoadError } from "./bits";
import { Count } from "./fx";
import { useNow } from "./providers";

export const LIVE_SPANS = [["live", "Live", 2], ["5m", "5m", 5], ["15m", "15m", 15], ["30m", "30m", 30], ["1h", "1h", 60]] as const;
/** Le etichette sotto al grafico restano al massimo sei, tre sul telefono. */
const STEPS = [0.5, 1, 2, 3, 5, 10, 15, 20, 30].map((m) => m * 60_000);
export type LiveSpan = (typeof LIVE_SPANS)[number][0];
const EVERY = 5000, LATE = 25_000, H = 300, TOP = 26, FOOT = 26, BASE = 26, RIGHT = 18, TICKS = 7;
const clock = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }), exact = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });

/** Linea dal vivo di un gioco: scorre con l'orologio e finisce in un pallino che pulsa finché le letture arrivano. */
export function LiveChart({ id, name, span }: { id: number; name: string; span: LiveSpan }) {
  const q = useQuery({
    queryKey: ["live-line", id], refetchInterval: EVERY, staleTime: 0, retry: 0,
    // Gli orari sono del server: qui si portano sull'orologio di chi guarda.
    queryFn: async () => { const d = await api<LiveLine>(`/api/games/${id}/live`), off = Date.now() - d.now; return { readAt: d.readAt === null ? null : d.readAt + off, line: d.line.map(([a, b, v]) => [a + off, b + off, v] as LiveLine["line"][number]) }; },
  });
  const now = useNow(), lost = useLive((s) => s.status === "lost");
  const line = q.data?.line ?? [], readAt = q.data?.readAt ?? null, minutes = LIVE_SPANS.find(([k]) => k === span)![2];
  if (!q.data) return q.isError ? <LoadError what="The live chart" error={q.error} retry={() => void q.refetch()} /> : <div className="skeleton mt-4 h-[384px]" aria-busy="true"><span className="sr-only">Loading the live chart</span></div>;
  const last = line.at(-1);
  if (!last || readAt === null) return <p className="grid h-[384px] place-items-center text-center text-soft">Waiting for the first live reading of this game.</p>;
  const at = now ?? readAt, late = at - readAt > LATE, from = Math.max(at - minutes * 60_000, line[0]![0]), base = valueAt(line, from) ?? last[2], diff = last[2] - base;
  const short = from > at - minutes * 60_000 + 30_000;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div><p className="num text-[clamp(32px,5vw,44px)] font-semibold leading-none tracking-tight"><Count value={last[2]} format={fmtInt} /></p>
          <p className={`num mt-2 flex flex-wrap items-center gap-x-1.5 font-medium ${diff > 0 ? "text-up" : diff < 0 ? "text-down" : "text-soft"}`}>
            {diff > 0 ? <ArrowUpRight className="size-4" aria-label="up" /> : diff < 0 ? <ArrowDownRight className="size-4" aria-label="down" /> : null}
            {diff === 0 ? "No change" : <>{fmtInt(Math.abs(diff))}{base > 0 && ` (${fmtPct((diff / base) * 100)})`}</>}
            <span className="font-normal text-soft">{short ? `since ${clock.format(from)}` : `in the last ${minutes === 60 ? "hour" : `${minutes} minutes`}`}</span></p></div>
        <p className="flex items-start gap-2 text-[13px]"><span className={`mt-1.5 size-2 rounded-full ${late ? "bg-warn" : "live-dot bg-up"}`} aria-hidden="true" />
          <span className="font-medium">{late ? (lost ? "Connection lost" : "Waiting for Roblox") : "Live"}<span className="num block font-normal text-soft">read {Math.max(0, Math.round((at - readAt) / 1000))}s ago</span></span></p>
      </div>
      <Moving line={line} readAt={readAt} late={late} ms={minutes * 60_000} label={`Players in ${name}, last ${minutes} minutes: ${fmtInt(last[2])} now, ${fmtInt(base)} at the start`} />
      <p className="mt-3 text-[13px] text-soft">Undertick asks Roblox every 5 seconds while this page is open. Roblox itself publishes a new count every minute or two, so the line stays flat in between.</p>
    </div>
  );
}

/** Il disegno si aggiorna a ogni fotogramma senza passare da React. Con "riduci movimento" solo una volta al secondo. */
function Moving({ line, readAt, late, ms, label }: { line: LiveLine["line"]; readAt: number; late: boolean; ms: number; label: string }) {
  const uid = useId(), box = useRef<HTMLDivElement>(null), dot = useRef<HTMLSpanElement>(null), tip = useRef<HTMLDivElement>(null), mark = useRef<SVGLineElement>(null);
  const stroke = useRef<SVGPathElement>(null), area = useRef<SVGPathElement>(null), ticks = useRef<SVGGElement>(null), high = useRef<HTMLSpanElement>(null), low = useRef<HTMLSpanElement>(null);
  const data = useRef({ line, readAt, late, ms }), hover = useRef<number | null>(null);
  const [width, setWidth] = useState(0);
  data.current = { line, readAt, late, ms };
  useEffect(() => { const ro = new ResizeObserver(([e]) => setWidth(Math.round(e!.contentRect.width))); ro.observe(box.current!); return () => ro.disconnect(); }, []);
  useEffect(() => {
    if (!width) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, W = width - RIGHT, floor = H - FOOT;
    let raf = 0, timer = 0, was = 0, lo = NaN, hi = NaN, end = NaN, span = NaN;
    const draw = () => {
      if (!stroke.current) return; // cambiando pagina un fotogramma può arrivare quando il disegno non c'è già più
      const d = data.current, now = Date.now(), k = calm || !was ? 1 : 1 - Math.exp(-(now - was) / 170);
      was = now;
      const v = view(d.line, d.late ? d.readAt : now, now, d.ms);
      const ease = (a: number, b: number) => (Number.isNaN(a) || Math.abs(b - a) < 1e-3 ? b : a + (b - a) * k);
      lo = ease(lo, v.lo); hi = ease(hi, v.hi); end = ease(end, v.end); span = ease(span, now - v.from);
      const t0 = now - span, x = (t: number) => ((t - t0) / span) * W, y = (n: number) => floor - BASE - ((n - lo) / (hi - lo)) * (floor - BASE - TOP);
      // Il tratto finale sale o scende verso il numero nuovo invece di saltare.
      const pts = v.points.map(([t, n], i) => [x(t), y(i >= v.points.length - v.tail ? end : n)] as const), path = pts.map(([a, b], i) => `${i ? "L" : "M"}${a.toFixed(1)} ${b.toFixed(1)}`).join("");
      const [ex, ey] = pts.at(-1)!;
      stroke.current!.setAttribute("d", path);
      area.current!.setAttribute("d", `${path}L${ex.toFixed(1)} ${floor}L${pts[0]![0].toFixed(1)} ${floor}Z`);
      dot.current!.style.transform = `translate(${ex}px, ${ey}px)`;
      const step = STEPS.find((s) => span / s <= (W < 520 ? 3 : TICKS - 1)) ?? 30 * 60_000, first = Math.ceil(t0 / step) * step;
      [...ticks.current!.children].forEach((el, i) => {
        const t = first + i * step, tx = x(t), on = t <= now && tx > 22 && tx < W - 14;
        el.setAttribute("visibility", on ? "visible" : "hidden");
        if (on) { el.setAttribute("x", tx.toFixed(1)); const s = (step < 60_000 ? exact : clock).format(t); if (el.textContent !== s) el.textContent = s; }
      });
      high.current!.textContent = fmtInt(v.max); low.current!.textContent = fmtInt(v.min);
      high.current!.style.transform = `translateY(${y(v.max) - 20}px)`; low.current!.style.transform = `translateY(${y(v.min) + 3}px)`;
      low.current!.style.visibility = v.max === v.min ? "hidden" : "visible";
      const hx = hover.current, t = hx === null ? 0 : t0 + (Math.min(hx, ex) / W) * span, n = hx === null ? null : valueAt(d.line, t);
      const show = n !== null && t >= v.points[0]![0];
      mark.current!.style.visibility = tip.current!.style.visibility = show ? "visible" : "hidden";
      if (show) {
        const px = x(t); mark.current!.setAttribute("x1", String(px)); mark.current!.setAttribute("x2", String(px));
        tip.current!.innerHTML = `<b class="font-semibold">${fmtInt(n)}</b> <span class="text-soft">${exact.format(t)}</span>`;
        tip.current!.style.transform = `translateX(${Math.max(0, Math.min(width - tip.current!.offsetWidth, px - tip.current!.offsetWidth / 2))}px)`;
      }
    };
    const frame = () => { draw(); raf = requestAnimationFrame(frame); };
    if (calm) { draw(); timer = window.setInterval(draw, 1000); } else frame();
    return () => { cancelAnimationFrame(raf); clearInterval(timer); };
  }, [width]);
  const color = "var(--color-up)";
  return (
    <div ref={box} role="img" aria-label={label} className="relative mt-3 touch-pan-y overflow-hidden" style={{ height: H }}
      onPointerMove={(e) => { hover.current = e.clientX - e.currentTarget.getBoundingClientRect().left; }} onPointerLeave={() => { hover.current = null; }}>
      <svg width={width} height={H} className="absolute inset-0" aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
          <mask id={`${uid}m`} maskUnits="userSpaceOnUse" x="0" y="0" width={width} height={H}><rect y={TOP} width={width} height={H - FOOT - TOP} fill={`url(#${uid}f)`} /></mask>
          <pattern id={`${uid}l`} width="5" height="8" patternUnits="userSpaceOnUse"><rect width="5" height="8" fill={color} opacity=".22" /><rect width="1.5" height="8" fill={color} opacity=".7" /></pattern>
        </defs>
        <line x1="0" x2={width} y1={H - FOOT + 0.5} y2={H - FOOT + 0.5} stroke="var(--color-line)" />
        <g mask={`url(#${uid}m)`}><path ref={area} fill={`url(#${uid}l)`} /></g>
        <path ref={stroke} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <line ref={mark} y1={TOP} y2={H - FOOT} stroke="var(--color-soft)" strokeWidth="1" visibility="hidden" />
        <g ref={ticks} fill="var(--color-soft)" fontSize="12" textAnchor="middle" className="num">{Array.from({ length: TICKS }, (_, i) => <text key={i} y={H - 6} visibility="hidden" />)}</g>
      </svg>
      <span ref={high} aria-hidden="true" className="num absolute left-0 top-0 rounded bg-panel/70 px-1 text-[12px] text-soft" /><span ref={low} aria-hidden="true" className="num absolute left-0 top-0 rounded bg-panel/70 px-1 text-[12px] text-soft" />
      <span ref={dot} aria-hidden="true" className="pointer-events-none absolute left-0 top-0"><span className="absolute -left-[5px] -top-[5px]"><i className={`block size-2.5 rounded-full ${late ? "bg-warn" : "live-dot live-tip bg-up"}`} /></span></span>
      <div ref={tip} aria-hidden="true" className="num pointer-events-none invisible absolute left-0 top-0 whitespace-nowrap rounded-md bg-raise px-2 py-0.5 text-[13px]" />
    </div>
  );
}
