"use client";
import { ScatterChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { init, use, type EChartsType } from "echarts/core";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { fmtCompact, fmtDate, fmtInt, fmtPlayers } from "@/lib/format";
import { sound } from "@/lib/sound";
import type { ExplorerRow } from "@/lib/types";

use([ScatterChart, GridComponent, TooltipComponent, LabelLayout, CanvasRenderer]);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const SOFT = "#9aa3b2", axis = { axisLine: { lineStyle: { color: "#333947" } }, axisTick: { show: false }, splitLine: { lineStyle: { color: "#1f232d" } } };
const FLOOR = 10;

/** Ogni punto è un gioco: a destra i più nuovi, in alto i più visitati, più grande chi ha più giocatori adesso. */
export function StudioChart({ sides }: { sides: { key: string; name: string; color: string; games: ExplorerRow[] }[] }) {
  const box = useRef<HTMLDivElement>(null), chart = useRef<EChartsType | null>(null), router = useRouter();
  useEffect(() => {
    const c = init(box.current!); chart.current = c;
    const ro = new ResizeObserver(() => c.resize()); ro.observe(box.current!);
    c.on("click", (p) => { const id = (p.data as { g?: ExplorerRow } | undefined)?.g?.id; if (id && matchMedia("(hover: hover)").matches) { sound.play("select"); router.push(`/games/${id}`); } });
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, [router]);
  useEffect(() => {
    const all = sides.flatMap((s) => s.games), most = Math.max(1, ...all.map((g) => g.playing ?? 0)), low = Math.min(...all.map((g) => Math.max(FLOOR, g.visits ?? 0)));
    const born = all.map((g) => Date.parse(g.createdAt!)), start = Math.min(...born), span = Math.max(1, Math.max(...born) - start);
    // Vicino ai bordi il nome va verso l'interno, così non copre i numeri dell'asse.
    const side = (g: ExplorerRow) => { const x = (Date.parse(g.createdAt!) - start) / span; return x < 0.15 ? "right" : x > 0.85 ? "left" : "top"; };
    const names = box.current!.clientWidth < 500 ? 2 : 4;
    const size = (g: ExplorerRow) => 7 + 27 * Math.sqrt((g.playing ?? 0) / most);
    chart.current?.setOption({
      animation: !matchMedia("(prefers-reduced-motion: reduce)").matches, animationDuration: 600, textStyle: { fontFamily: getComputedStyle(document.body).fontFamily },
      grid: { left: 4, right: 24, top: 26, bottom: 6, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
      xAxis: { ...axis, type: "time", boundaryGap: ["4%", "4%"], splitLine: { show: false }, axisLabel: { color: SOFT, hideOverlap: true } },
      yAxis: { ...axis, type: "log", min: 10 ** Math.floor(Math.log10(low)), axisLabel: { color: SOFT, formatter: (v: number) => fmtCompact(v) } },
      tooltip: { backgroundColor: "#191c24", borderColor: "#333947", textStyle: { color: "#f4f6fa", fontSize: 13 }, confine: true,
        formatter: (p: { data: { g: ExplorerRow } }) => { const g = p.data.g; return `<b style="display:block;max-width:230px;overflow:hidden;text-overflow:ellipsis">${esc(g.name)}</b>created ${fmtDate(g.createdAt!)}<br>${fmtCompact(g.visits)} visits<br>${fmtPlayers(g.playing)} now`; } },
      series: sides.map((s, i) => {
        const named = new Set([...s.games].sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0)).slice(0, names).map((g) => g.id));
        return { id: `side${i}`, type: "scatter", z: 2 + i, labelLayout: { hideOverlap: true }, itemStyle: { color: s.color, opacity: 0.62, borderColor: "#0f1116", borderWidth: 1 }, emphasis: { scale: 1.25, itemStyle: { opacity: 1 } },
          data: s.games.map((g) => ({ g, value: [Date.parse(g.createdAt!), Math.max(FLOOR, g.visits ?? 0)], symbolSize: size(g),
            label: { show: named.has(g.id), formatter: () => g.name, position: side(g), distance: 5, color: "#f4f6fa", fontSize: 12, textBorderColor: "#0f1116", textBorderWidth: 3, width: 120, overflow: "truncate" } })) };
      }),
    }, { replaceMerge: ["series"] });
  }, [sides]);
  return <div ref={box} role="img" aria-label={`Total visits by creation date for ${sides.map((s) => `${fmtInt(s.games.length)} games by ${s.name}`).join(" and ")}. The same numbers are in the table below.`} className="mt-2 h-[340px] w-full lg:h-[400px] xl:h-auto xl:min-h-[400px] xl:flex-1" />;
}
