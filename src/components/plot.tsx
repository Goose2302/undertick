"use client";
import { EffectScatterChart, LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, TooltipComponent } from "echarts/components";
import { init, use, type EChartsType } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { fmtCompact, fmtInt } from "@/lib/format";
import { splitGaps } from "@/lib/gaps";
import type { Before } from "@/lib/past";
import type { GameEvent } from "@/lib/types";

use([LineChart, EffectScatterChart, GridComponent, TooltipComponent, MarkLineComponent, CanvasRenderer]);

const C = { ink: "#f4f6fa", soft: "#9aa3b2", line: "#1f232d", raise: "#191c24", edge: "#333947" };

export interface PlotLine { key: string; name: string; color: string; data: [ms: number, value: number | null][]; before?: Before; /** Ogni quanto c'è un punto: serve a vedere dove mancano le letture. */ bucketSec?: number }
const BEFORE = { dots: "one reading", records: "record", steps: "average" } as const;
const EVENT: Record<GameEvent["kind"], string> = { update: "Game update", breakout: "Player breakout", rename: "Name change" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`); // i nomi li scrivono i creator

export function Plot({ lines, events = [], height = 320, fromZero = true, label, dayScale, live, format = fmtInt }: { lines: PlotLine[]; events?: GameEvent[]; height?: number; fromZero?: boolean; label: string; dayScale?: boolean; live?: boolean; format?: (v: number) => string }) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<EChartsType | null>(null);
  useEffect(() => {
    const c = init(box.current!, null, { renderer: "canvas" });
    chart.current = c;
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(box.current!);
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, []);
  useEffect(() => {
    const day = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short" }), hour = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const full = new Intl.DateTimeFormat("en-US", dayScale ? { day: "numeric", month: "long", year: "numeric" } : { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    const times = lines.flatMap((l) => [l.data, l.before?.dots, l.before?.records, l.before?.steps].flatMap((d) => (d?.length ? [d[0]![0], d.at(-1)![0]] : [])));
    const years = Math.max(...times) - Math.min(...times) > 300 * 86_400_000, month = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric" });
    const short = !dayScale && Math.max(...times) - Math.min(...times) < 36 * 3_600_000;
    const font = getComputedStyle(document.body).fontFamily;
    const cut = lines.map((l) => (l.bucketSec ? splitGaps(l.data as [number, number][], l.bucketSec * 1000) : { line: l.data, gaps: [] }));
    chart.current?.setOption({
      animation: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 900, animationEasing: "cubicOut", animationDurationUpdate: 300,
      textStyle: { fontFamily: font },
      grid: { left: 8, right: 14, top: 14, bottom: 4, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { type: "time", axisLine: { lineStyle: { color: C.edge } }, axisTick: { show: false }, splitLine: { show: false }, minInterval: short ? undefined : 86_400_000, axisPointer: { lineStyle: { color: C.soft, type: "solid", width: 1 } },
        axisLabel: { color: C.soft, fontSize: 12, hideOverlap: true, formatter: (v: number) => (short ? hour : years ? month : day).format(v) } },
      yAxis: { type: "value", scale: !fromZero, min: fromZero ? 0 : undefined, splitNumber: 4, axisLabel: { color: C.soft, fontSize: 12, formatter: (v: number) => (v > 0 && v < 10 ? format(v) : fmtCompact(v)) }, splitLine: { lineStyle: { color: C.line } } },
      tooltip: { trigger: "axis", backgroundColor: C.raise, borderColor: C.edge, padding: [10, 12], textStyle: { color: C.ink, fontSize: 13 }, confine: true, transitionDuration: 0,
        formatter: (all: { value: [number, number]; seriesName: string; seriesType: string; seriesId: string; color: string }[]) => {
          // Dove il tratteggio tocca la prima lettura di Undertick basta il valore di Undertick.
          const own = new Set(all.map((p) => p.seriesId)), note = (id: string) => BEFORE[id.split(":")[1] as keyof typeof BEFORE];
          const ps = all.filter((p) => p.seriesType === "line" && !p.seriesId.endsWith(":gap") && p.value[1] !== null && !(note(p.seriesId) && own.has(p.seriesId.split(":")[0]!)));
          if (!ps.length) return "";
          const t = ps[0]!.value[0], step = lines[0]!.data.length > 1 ? lines[0]!.data[1]![0] - lines[0]!.data[0]![0] : 0;
          const ev = events.filter((e) => Math.abs(e.t * 1000 - t) <= Math.max(step / 2, 1));
          return `<div style="color:${C.soft};margin-bottom:4px">${full.format(t)}</div>${ps.map((p) => `<div style="display:flex;gap:10px;align-items:center"><i style="width:10px;height:3px;border-radius:2px;background:${p.color}"></i><span style="max-width:200px;overflow:hidden;text-overflow:ellipsis">${esc(p.seriesName)}</span>${note(p.seriesId) ? `<span style="color:${C.soft}">${note(p.seriesId)}</span>` : ""}<b style="margin-left:auto;font-weight:600">${format(p.value[1])}</b></div>`).join("")}${ev.map((e) => `<div style="color:${C.soft};margin-top:4px">${EVENT[e.kind]}</div>`).join("")}`;
        } },
      series: [...lines.map((l, i) => ({
        id: l.key, name: l.name, type: "line", data: cut[i]!.line, color: l.color, smooth: 0.25, smoothMonotone: "x", symbol: "circle", symbolSize: 8, showSymbol: l.data.length < 3,
        lineStyle: { width: 2, cap: "round", shadowColor: `${l.color}99`, shadowBlur: 10, shadowOffsetY: 2 }, emphasis: { disabled: true },
        areaStyle: lines.length === 1 ? { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${l.color}55` }, { offset: 1, color: `${l.color}00` }] } } : undefined,
        markLine: i === 0 && events.length ? { silent: true, symbol: "none", animation: false, label: { show: false }, lineStyle: { color: C.edge, width: 1, type: "solid" }, data: events.map((e) => ({ xAxis: e.t * 1000 })) } : undefined,
      })), ...lines.flatMap((l, i) => (cut[i]!.gaps.length ? [{
        id: `${l.key}:gap`, name: l.name, type: "line", data: cut[i]!.gaps, color: l.color, connectNulls: false, silent: true, emphasis: { disabled: true }, symbol: "circle", symbolSize: 6, showSymbol: true, showAllSymbol: true, lineStyle: { width: 1.5, type: "dashed", opacity: 0.6 },
      }] : [])), ...lines.flatMap((l) => (Object.keys(BEFORE) as (keyof typeof BEFORE)[]).filter((k) => l.before?.[k].length).map((k) => ({
        id: `${l.key}:${k}`, name: l.name, type: "line", data: l.before![k], color: l.color, connectNulls: false, emphasis: { disabled: true }, z: 3,
        showSymbol: k !== "steps", showAllSymbol: true, symbol: k === "records" ? "diamond" : "circle", symbolSize: k === "records" ? 11 : 6,
        lineStyle: { width: k === "records" ? 0 : 1.5, type: k === "steps" ? "dashed" : "dotted", opacity: 0.75 },
      }))), ...(live ? lines.filter((l) => l.data.length > 2).map((l) => ({
        id: `${l.key}-now`, name: l.name, type: "effectScatter", data: [l.data.at(-1)!], color: l.color, symbolSize: 7, silent: true, tooltip: { show: false }, z: 5,
        rippleEffect: { scale: 3.4, brushType: "stroke", period: 3 }, showEffectOn: matchMedia("(prefers-reduced-motion: reduce)").matches ? "emphasis" : "render",
      })) : [])],
    }, { replaceMerge: ["series"] });
  }, [lines, events, fromZero, dayScale, live, format]);
  return <div ref={box} role="img" aria-label={label} style={{ height }} className="w-full" />;
}
