"use client";
import { CustomChart, EffectScatterChart, LineChart, ScatterChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { init, use, type EChartsType } from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { fmtCompact, fmtInt } from "@/lib/format";
import { LAUNCH_DAYS, type benchCurve } from "@/lib/launch";
import { sound } from "@/lib/sound";
import type { LaunchHit } from "@/lib/types";

use([ScatterChart, EffectScatterChart, LineChart, CustomChart, GridComponent, TooltipComponent, CanvasRenderer]);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SOFT = "#9aa3b2", axis = { nameTextStyle: { color: SOFT }, axisLine: { lineStyle: { color: "#333947" } }, axisTick: { show: false }, splitLine: { lineStyle: { color: "#1f232d" } } };
type Api = { coord: (v: [number, number]) => [number, number] };

/** Ogni punto è un successo di oggi, la fascia è la metà centrale per età. `mine` è il gioco da controllare. */
export function LaunchChart({ hits, curve, mine }: { hits: LaunchHit[]; curve: ReturnType<typeof benchCurve>; mine: { day: number; visits: number; name: string } }) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<EChartsType | null>(null), router = useRouter();
  useEffect(() => {
    const c = init(box.current!); chart.current = c;
    const ro = new ResizeObserver(() => c.resize()); ro.observe(box.current!);
    c.on("click", (p) => { const id = (p.data as { id?: number } | undefined)?.id; if (id && matchMedia("(hover: hover)").matches) { sound.play("select"); router.push(`/games/${id}`); } });
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, [router]);
  useEffect(() => {
    chart.current?.setOption({
      animation: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 700, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily },
      grid: { left: 4, right: 18, top: 34, bottom: 30, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { ...axis, type: "value", min: 0, max: LAUNCH_DAYS, interval: 15, name: "Days since the game was created", nameLocation: "middle", nameGap: 28, splitLine: { show: false }, axisLabel: { color: SOFT } },
      yAxis: { ...axis, type: "log", min: 1e3, max: 1e9, name: "Total visits", nameTextStyle: { color: SOFT, align: "left" }, axisLabel: { color: SOFT, formatter: (v: number) => fmtCompact(v) } },
      tooltip: { backgroundColor: "#191c24", borderColor: "#333947", textStyle: { color: "#f4f6fa", fontSize: 13 }, confine: true,
        formatter: (p: { data: { g?: LaunchHit } }) => { const g = p.data.g; return g ? `<b style="display:block;max-width:230px;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</b>${fmtCompact(g.visits)} visits in ${fmtInt(Math.max(1, Math.round(g.age)))} days<br>${fmtInt(g.playing)} players now` : ""; } },
      series: [
        { id: "band", type: "custom", silent: true, z: 1, clip: true, data: curve.length ? [[curve[0]!.day, curve[0]!.mid]] : [], tooltip: { show: false }, renderItem: (_: unknown, api: Api) => ({ type: "polygon", shape: { points: [...curve.map((c) => api.coord([c.day, c.high])), ...[...curve].reverse().map((c) => api.coord([c.day, c.low]))] }, style: { fill: "rgba(100,206,251,.16)" } }) },
        { id: "hits", type: "scatter", z: 2, symbolSize: 6, data: hits.map((g) => ({ id: g.id, value: [g.age, g.visits], g })), itemStyle: { color: "rgba(58,159,212,.5)" }, emphasis: { scale: 1.8, itemStyle: { color: "#64cefb" } }, animationDelay: (i: number) => Math.min(i, 600) },
        { id: "mid", type: "line", z: 3, silent: true, symbol: "none", data: curve.map((c) => [c.day, c.mid]), lineStyle: { color: "#64cefb", width: 2 }, tooltip: { show: false } },
      ],
    });
  }, [hits, curve]);
  // Da solo: mentre si muove un cursore cambia un punto, e ridare al grafico anche gli altri mille lo rallenta.
  useEffect(() => {
    // Il nome va dalla parte con più posto e si accorcia lì: sul telefono non deve uscire dal grafico.
    const left = mine.day > LAUNCH_DAYS / 2, room = (box.current!.clientWidth - 60) * (left ? mine.day : LAUNCH_DAYS - mine.day) / LAUNCH_DAYS;
    chart.current?.setOption({ series: [
      { id: "mine", type: "effectScatter", z: 5, silent: true, tooltip: { show: false }, data: [[mine.day, Math.max(1e3, mine.visits)]], symbolSize: 13, itemStyle: { color: "#e6c65c", borderColor: "#07080b", borderWidth: 2 }, rippleEffect: { scale: 3, brushType: "stroke", period: 3.5 }, showEffectOn: matchMedia("(prefers-reduced-motion: reduce)").matches ? "emphasis" : "render",
        label: { show: true, formatter: () => mine.name, position: left ? "left" : "right", distance: 9, color: "#f4f6fa", fontWeight: 600, fontSize: 13, textBorderColor: "#0f1116", textBorderWidth: 4, width: Math.min(150, room - 16), overflow: "truncate" } },
    ] });
  }, [mine.day, mine.visits, mine.name]);
  return <div ref={box} role="img" aria-label={`Total visits by age for ${fmtInt(hits.length)} games with 1,000+ players, with the usual range. The result for your game is written next to the chart.`} className="mt-2 h-[380px] w-full lg:h-[440px]" />;
}
