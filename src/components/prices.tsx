"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtCompact, fmtInt } from "@/lib/format";
import { comparePrice, MIN_PASS_GAMES, PASS_SIZES, PRICE_STEPS, priceBars, stepOf } from "@/lib/passes";
import { sound } from "@/lib/sound";
import type { PassKindRow, PassPrices } from "@/lib/types";
import { GameIcon, LoadError } from "./bits";
import { Count } from "./fx";

const MAX = 10_000, STEPS = 100;
/** Il cursore sale in proporzione, da 5 a 10.000 Robux: tra 50 e 100 c'è lo stesso spazio che tra 500 e 1.000. */
const toPrice = (s: number) => { const v = 5 * (MAX / 5) ** (s / STEPS), m = v < 100 ? 1 : v < 1000 ? 10 : 100; return Math.round(v / m) * m; };
const toStep = (p: number) => Math.min(STEPS, Math.max(0, Math.log(Math.max(p, 5) / 5) / Math.log(MAX / 5) * STEPS));
const robux = (v: number) => `${fmtInt(v)} R$`;
const pct = (v: number) => (v > 0 && v < 1 ? "under 1%" : `${Math.round(v)}%`);
const genreName = (name: string) => (name === "All" ? "No genre chosen" : name); // "All" è il valore di Roblox per chi non ha scelto

function Range({ k }: { k: PassKindRow }) {
  return <span aria-hidden="true" className="relative block h-2 rounded bg-line"><motion.span className="absolute inset-y-0 min-w-1 rounded bg-[#3a9fd4]" initial={false} animate={{ left: `${toStep(k.low)}%`, width: `${toStep(k.high) - toStep(k.low)}%` }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.3, 1] }} /><motion.span className="absolute -inset-y-1 -ml-px w-0.5 rounded bg-ink" initial={false} animate={{ left: `${toStep(k.mid)}%` }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.3, 1] }} /></span>;
}

function Bars({ k, price }: { k: PassKindRow; price: number }) {
  const bars = priceBars(k.prices), top = Math.max(...bars, 1), mine = stepOf(price);
  const band = (i: number) => (i === PRICE_STEPS.length - 1 ? `${fmtInt(PRICE_STEPS[i])} or more` : `${PRICE_STEPS[i]} to ${fmtInt(PRICE_STEPS[i + 1]! - 1)}`);
  return (
    <div>
      <ul className="flex h-44 items-end gap-1 sm:gap-1.5" aria-label="Games by price">{bars.map((n, i) => (
        <li key={i} title={`${band(i)} Robux: ${fmtInt(n)} ${n === 1 ? "game" : "games"}`} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center"><span className="sr-only">{band(i)} Robux: {n} games{i === mine ? ", your price is here" : ""}</span>
          <span aria-hidden="true" className={`num text-[12px] ${i === mine ? "font-semibold text-ink" : "text-soft"}`}>{n > 0 && n / k.games < 0.01 ? "<1" : Math.round(n / k.games * 100)}%</span>
          <motion.span aria-hidden="true" className={`mt-1 block rounded-t transition-colors duration-300 ${i === mine ? "bg-accent" : "bg-[#28536b]"}`} initial={{ height: 0 }} animate={{ height: `${n / top * 78}%` }} transition={{ duration: 0.6, delay: i * 0.02, ease: [0.2, 0.8, 0.3, 1] }} style={{ minHeight: 2 }} /></li>))}</ul>
      <div aria-hidden="true" className="num flex gap-1 border-t border-line pt-1.5 text-[12px] text-soft sm:gap-1.5">{PRICE_STEPS.map((s, i) => <span key={s} className={`min-w-0 flex-1 text-center ${i === mine ? "text-ink" : ""}`}>{s >= 1000 ? fmtCompact(s) : s}{i === PRICE_STEPS.length - 1 ? "+" : ""}</span>)}</div>
      <p className="mt-1.5 text-[13px] text-soft">Lowest price of each band, in Robux.</p>
    </div>
  );
}

function Check({ k }: { k: PassKindRow }) {
  const [price, setPrice] = useState(199), c = comparePrice(k.prices, price);
  const where = price < k.low ? "Below the usual range" : price > k.high ? "Above the usual range" : "Inside the usual range";
  const slide = (s: number) => { sound.play("step", Math.floor(s / STEPS * 7.99)); setPrice(toPrice(s)); };
  return (
    <section className="panel grid grid-cols-1 lg:grid-cols-[22rem_minmax(0,1fr)]" aria-labelledby="check">
      <div className="min-w-0 border-b border-line p-5 lg:border-r lg:border-b-0"><h2 id="check" className="text-[16px] font-semibold">Check a price</h2><p className="mt-0.5 text-[13px] text-soft">{k.label}, {fmtInt(k.games)} games</p>
        <label className="mt-5 flex items-center justify-between gap-3"><span>Your price in Robux</span><input type="number" inputMode="numeric" min={1} max={1_000_000} className="ctl num w-36 text-right !text-[18px] font-semibold" value={price || ""} onChange={(e) => setPrice(Math.min(1_000_000, Math.max(0, Math.round(Number(e.target.value)))))} /></label>
        <input type="range" className="range mt-2" min={0} max={STEPS} step={1} value={Math.round(toStep(price))} aria-label="Your price" aria-valuetext={`${fmtInt(price)} Robux`} style={{ "--fill": `${toStep(price)}%` } as React.CSSProperties} onChange={(e) => slide(Number(e.target.value))} />
        {price > 0 ? <div className="mt-4">
          <p className="text-[20px] leading-tight font-semibold tracking-tight">{where}</p><p className="num mt-1 text-soft">Half of the games ask {robux(k.low)} to {robux(k.high)}, the middle one {robux(k.mid)}.</p>
          <div aria-hidden="true" className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded">{([[c.less, "bg-[#28536b]"], [c.same, "bg-accent"], [c.more, "bg-[#3a4152]"]] as const).map(([v, color], i) => <motion.span key={i} className={color} initial={false} animate={{ width: `${v}%` }} transition={{ duration: 0.35, ease: "easeOut" }} />)}</div>
          <dl className="num mt-2.5 grid grid-cols-3 text-[13px]">{([["ask less", c.less, "text-left"], ["ask the same", c.same, "text-center"], ["ask more", c.more, "text-right"]] as const).map(([l, v, a]) => <div key={l} className={`flex flex-col-reverse ${a}`}><dt className="text-soft">{l}</dt><dd className="font-semibold">{pct(v)}</dd></div>)}</dl></div>
          : <p className="mt-4 text-soft">Type a price of 1 Robux or more.</p>}
      </div>
      <div className="min-w-0 p-5"><Bars key={k.kind} k={k} price={price} />
        <h3 className="mt-5 border-t border-line pt-4 text-[13px] text-soft">{k.kind === "all" ? "Biggest of these games, with their middle price" : "Biggest of these games that sell it"}</h3>
        <ul className="mt-2 grid gap-x-5 gap-y-1 sm:grid-cols-2">{k.top.map((g) => <li key={g.id} className="relative flex min-w-0 items-center gap-3 rounded-lg py-1.5"><GameIcon g={g} size={34} /><span className="min-w-0 flex-1"><Link href={`/games/${g.id}`} onClick={() => sound.play("select")} className="block truncate font-medium after:absolute after:inset-0 hover:text-accent">{g.name}</Link><span className="block truncate text-[13px] text-soft">{g.pass}</span></span><span className="num font-semibold whitespace-nowrap">{robux(g.price)}</span></li>)}</ul></div>
    </section>
  );
}

export function Prices() {
  const [min, setMin] = useState<number>(1000), [genre, setGenre] = useState(""), [theme, setTheme] = useState(""), [kind, setKind] = useState<PassKindRow["kind"]>("all");
  const q = useQuery({ queryKey: ["prices", min, genre, theme], queryFn: () => api<PassPrices>(`/api/prices?min=${min}&genre=${encodeURIComponent(genre)}&theme=${encodeURIComponent(theme)}`), placeholderData: keepPreviousData, staleTime: 300_000 });
  const d = q.data, kinds = useMemo(() => d?.kinds ?? [], [d]), picked = kinds.find((k) => k.kind === kind) ?? kinds[0];
  const options = (list: { name: string; games: number }[], now: string) => (now && !list.some((g) => g.name === now) ? [{ name: now, games: 0 }, ...list] : list);
  const choose = (k: PassKindRow["kind"]) => { sound.play("select"); setKind(k); const box = document.getElementById("check"); if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <main className="space-y-5 px-4 py-6 lg:px-7">
      <div><h1 className="text-[24px] font-semibold tracking-tight">Pass prices</h1><p className="mt-1 max-w-2xl text-soft">What real games ask for their game passes, by genre and by kind of pass. Check a price before you set it.</p></div>
      <div className="flex flex-wrap items-center gap-3"><div className="seg" role="group" aria-label="Players online now">{PASS_SIZES.map((s, i) => <button key={s} type="button" aria-pressed={min === s} onClick={() => { sound.play("step", i); setMin(s); }}>{fmtCompact(s)}+ players</button>)}</div>
        <select aria-label="Genre" className="ctl max-w-full sm:max-w-60" value={genre} onChange={(e) => { sound.play("open"); setGenre(e.target.value); setTheme(""); }}><option value="">All genres</option>{options(d?.genres ?? [], genre).map((g) => <option key={g.name} value={g.name}>{genreName(g.name)}</option>)}</select>
        {genre && (theme || (d?.themes.length ?? 0) > 0) && <select aria-label="Theme" className="ctl max-w-full sm:max-w-60" value={theme} onChange={(e) => { sound.play("open"); setTheme(e.target.value); }}><option value="">All themes</option>{options(d?.themes ?? [], theme).map((g) => <option key={g.name}>{g.name}</option>)}</select>}
        {d && <p role="status" className="num text-soft sm:ml-auto">{fmtInt(d.passes)} passes in {fmtInt(d.selling)} games</p>}</div>
      {q.isError ? <LoadError what="The price list" error={q.error} retry={() => void q.refetch()} /> : !d ? <><span className="skeleton block h-24 rounded-xl" /><span className="skeleton block h-96 rounded-xl" /></> : !picked || !d.shop ? <p className="panel p-6 text-soft">Fewer than {MIN_PASS_GAMES} of these games sell passes, too few to call a price typical. Try a lower number of players or another genre.</p> : (
        <div className={`space-y-5 transition-opacity ${q.isPlaceholderData ? "opacity-60" : ""}`}>
          <dl className="num panel grid grid-cols-2 gap-px overflow-hidden bg-line lg:grid-cols-4">{([["Games that sell passes", d.selling / d.read * 100, (v: number) => `${Math.round(v)}%`], ["Passes in a typical game", d.shop.count, (v: number) => fmtInt(v)], ["Its cheapest pass", d.shop.cheapest, robux], ["Its most expensive pass", d.shop.dearest, robux]] as const).map(([l, v, f]) => <div key={l} className="flex flex-col-reverse justify-end bg-panel p-4"><dt className="mt-1 text-[13px] text-soft">{l}</dt><dd className="text-[24px] leading-tight font-semibold tracking-tight"><Count value={v} format={(x) => f(Math.round(x))} /></dd></div>)}</dl>
          <Check k={picked} />
          <section className="panel overflow-hidden" aria-labelledby="kinds"><div className="p-5 pb-3"><h2 id="kinds" className="text-[16px] font-semibold">Prices by kind of pass</h2><p className="mt-0.5 text-[13px] text-soft">Choose a kind to check your price against it. Half of the games are inside the usual range.<span className="hidden md:inline"> The line is the middle price.</span></p></div>
            <table className="data"><thead><tr><th className="text-left">Kind</th><th className="hidden text-right sm:table-cell">Games that sell it</th><th className="hidden w-2/5 text-left md:table-cell">From 5 to 10k Robux</th><th className="text-right">Usual range</th><th className="text-right">Middle</th></tr></thead>
              <tbody>{kinds.map((k) => <tr key={k.kind} className={`relative ${k === picked ? "bg-raise" : ""}`}><td><button type="button" aria-pressed={k === picked} onClick={() => choose(k.kind)} className="min-h-8 text-left font-medium after:absolute after:inset-0 hover:text-accent">{k.label}</button></td>
                <td className="num hidden text-right sm:table-cell">{fmtInt(k.games)} <span className="inline-block w-12 text-soft">{pct(k.games / d.selling * 100)}</span></td><td className="hidden md:table-cell"><Range k={k} /></td><td className="num text-right whitespace-nowrap text-soft">{fmtInt(k.low)}–{fmtInt(k.high)}</td><td className="num text-right font-semibold whitespace-nowrap">{robux(k.mid)}</td></tr>)}</tbody></table></section>
        </div>)}
      <details className="panel p-5"><summary className="cursor-pointer font-semibold">Where these prices come from</summary><div className="mt-3 max-w-3xl space-y-3 text-soft"><p>Prices are real, read from Roblox for the passes on sale in the games of our catalog. Items sold inside a game are not included. Each game counts once: when it sells several passes of a kind we take its middle price, so a game with 50 passes does not weigh more than the others.</p>
        <p>The kind of a pass is our own reading of its name, mostly in English.{d && d.passes > 0 && ` Here it recognizes ${Math.round(d.named / d.passes * 100)}% of the passes. The others count only under All passes.`} Kinds sold by fewer than {MIN_PASS_GAMES} games are left out.</p><p>Roblox does not publish how many passes other games sell, so this page shows what they ask, not which price earns the most.</p></div></details>
    </main>
  );
}
