"use client";
import { ScatterChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { init, use, type EChartsType } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { fmtCompact, fmtInt } from "@/lib/format";
import type { GenreRow } from "@/lib/types";

use([ScatterChart, GridComponent, TooltipComponent, LabelLayout, CanvasRenderer]);
/** Sotto questa soglia la quota ai giochi nuovi la decide un gioco solo: "0%" o "100%" non direbbe niente del genere. */
const MIN_ACTIVE = 10;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function Bubbles({ rows }: { rows: GenreRow[] }) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<EChartsType | null>(null);
  useEffect(() => { const c = init(box.current!); chart.current = c; const ro = new ResizeObserver(() => c.resize()); ro.observe(box.current!); return () => { ro.disconnect(); c.dispose(); chart.current = null; }; }, []);
  useEffect(() => {
    const data = [...rows].filter((g) => g.active >= MIN_ACTIVE).sort((a, b) => b.playing - a.playing).slice(0, 40), max = data[0]?.playing ?? 1, axis = { nameTextStyle: { color: "#9aa3b2" }, axisLine: { lineStyle: { color: "#333947" } }, axisTick: { show: false }, splitLine: { lineStyle: { color: "#1f232d" } } };
    chart.current?.setOption({
      animation: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 900, animationEasing: "elasticOut", animationDelay: (i: number) => i * 25, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily },
      grid: { left: 8, right: 30, top: 78, bottom: 30, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { ...axis, type: "log", name: "Active games", nameLocation: "middle", nameGap: 28, axisLabel: { color: "#9aa3b2", formatter: (v: number) => fmtCompact(v) } }, yAxis: { ...axis, type: "value", name: "Players in new games", nameGap: 56, nameTextStyle: { color: "#9aa3b2", align: "left" }, min: 0, axisLabel: { color: "#9aa3b2", formatter: "{value}%" } },
      tooltip: { backgroundColor: "#191c24", borderColor: "#333947", textStyle: { color: "#f4f6fa", fontSize: 13 }, confine: true, formatter: (p: { data: { g: GenreRow } }) => { const g = p.data.g; return `<b>${esc(g.name)}</b><br>${fmtCompact(g.playing)} players<br>${fmtInt(g.active)} active games<br>${g.newShare.toFixed(1)}% of players in new games`; } },
      series: [{ type: "scatter", data: data.map((g) => ({ name: g.name === "All" ? "No genre chosen" : g.name, value: [g.active, g.newShare], symbolSize: 10 + Math.sqrt(g.playing / max) * 74, g })), itemStyle: { color: "rgba(58,159,212,.42)", borderColor: "#64cefb", borderWidth: 1.5, shadowBlur: 18, shadowColor: "rgba(58,159,212,.35)" },
        label: { show: true, formatter: "{b}", color: "#f4f6fa", fontSize: 12, position: "top", textBorderColor: "#0f1116", textBorderWidth: 3 }, labelLayout: { hideOverlap: true }, emphasis: { scale: 1.12, itemStyle: { color: "rgba(100,206,251,.7)" } } }],
    });
  }, [rows]);
  return <div ref={box} role="img" aria-label="Genres by active games and share of players in new games. The same figures are in the table below." className="mt-2 h-[430px] w-full" />;
}
