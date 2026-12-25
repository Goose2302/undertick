"use client";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api-client";
import { fmtAgo, fmtInt } from "@/lib/format";
import { priceToScale, type PriceStats, type Where } from "@/lib/passes";
import { sound } from "@/lib/sound";
import type { PassCheck } from "@/lib/types";
import { LoadError } from "./bits";

const EASE = { duration: 0.5, ease: [0.2, 0.8, 0.3, 1] } as const, SHOWN = 6;
const robux = (v: number) => `${fmtInt(v)} R$`;
const WHERE: Record<Where, string> = { below: "Below usual", usual: "Usual price", above: "Above usual" };

/** Dove stanno i prezzi soliti, da 5 a 10.000 Robux. La riga è il prezzo di mezzo, il punto (se c'è) il prezzo da confrontare. */
export function PriceRange({ k, price }: { k: Pick<PriceStats, "low" | "mid" | "high">; price?: number }) {
  const low = priceToScale(k.low), high = priceToScale(k.high);
  return (
    <span aria-hidden="true" className="relative block h-2 rounded bg-line">
      <motion.span className="absolute inset-y-0 min-w-1 rounded bg-[#3a9fd4]" initial={false} animate={{ left: `${low}%`, width: `${high - low}%` }} transition={EASE} />
      {price === undefined ? <motion.span className="absolute -inset-y-1 -ml-px w-0.5 rounded bg-ink" initial={false} animate={{ left: `${priceToScale(k.mid)}%` }} transition={EASE} />
        : <motion.span className="absolute top-1/2 -mt-1.5 -ml-1.5 size-3 rounded-full border-2 border-panel bg-ink" initial={{ left: `${priceToScale(k.mid)}%` }} animate={{ left: `${priceToScale(price)}%` }} transition={EASE} />}
    </span>
  );
}

const withWhom = (g: NonNullable<PassCheck["group"]>) => {
  const size = `with ${fmtInt(g.min)}+ players that sell passes`;
  return g.genre ? `Compared with ${fmtInt(g.games)} ${g.theme ?? g.genre} games ${size}.` : `Too few games of this genre sell passes, so this compares with ${fmtInt(g.games)} games of every genre ${size}.`;
};

/** I pass del gioco accanto a quelli dei giochi simili, e i tipi che i simili vendono e lui no. `readAt` cambia quando il listino viene riletto. */
export function PassCheckPanel({ id, readAt }: { id: number; readAt: string | null }) {
  const q = useQuery({ queryKey: ["passes", id, readAt], queryFn: () => api<PassCheck>(`/api/games/${id}/passes`), staleTime: 300_000,
    placeholderData: (old, last) => (last?.queryKey[1] === id ? old : undefined) }); // rileggendo il listino resta quello di prima, cambiando gioco no
  const [all, setAll] = useState(false), d = q.data;
  if (q.isError) return <LoadError what="The pass comparison" error={q.error} retry={() => void q.refetch()} />;
  const count = (w: Where) => d!.passes.filter((p) => p.where === w).length;
  const compared = d?.passes.filter((p) => p.where) ?? [], list = [...compared, ...(d?.passes.filter((p) => !p.where) ?? [])], shown = all ? list : list.slice(0, SHOWN);
  const others = d?.group?.genre ? "similar games" : "other games"; // senza genere il gruppo è tutto il catalogo, e non sono giochi simili
  return (
    <section className="panel p-5" aria-labelledby="passes" aria-busy={!d}><h2 id="passes" className="text-[16px] font-semibold">Game passes against {others}</h2>
      {!d ? <span className="skeleton mt-3 block h-64" /> : <>
        {d.group && d.at && <p className="mt-0.5 text-[13px] text-soft">{withWhom(d.group)}</p>}
        {!d.at ? <p className="mt-2 text-soft">Prices have not been read yet.</p> : !d.passes.length ? <p className="mt-3 text-soft">This game sells no game passes.{d.group && ` A typical one of those games sells ${d.group.count}.`} Items sold inside the game are under Sales, above.</p> : <>
          {compared.length > 0 && <dl className="num mt-4 grid grid-cols-3 gap-3">{(["below", "usual", "above"] as const).map((w) => <div key={w} className="flex flex-col-reverse justify-end"><dt className="text-[13px] text-soft">{WHERE[w]}</dt><dd className="text-[21px] leading-tight font-semibold tracking-tight">{count(w)}</dd></div>)}</dl>}
          {compared.length > 0 && <ul className="mt-3">{shown.map((p, i) => p.usual && p.where && (
            <li key={i} className="border-t border-line py-2.5">
              <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 truncate font-medium" title={p.name}>{p.name}</span><span className="num font-semibold whitespace-nowrap">{robux(p.price)}</span></div>
              <div className="num mt-0.5 flex flex-wrap justify-between gap-x-3 text-[13px] text-soft"><span>{p.usual.label}, usually {fmtInt(p.usual.low)}–{robux(p.usual.high)}</span><span className={p.where === "usual" ? "" : "text-ink"}>{WHERE[p.where]}</span></div>
              <div className="mt-2 mb-1"><PriceRange k={p.usual} price={p.price} /></div>
            </li>))}</ul>}
          {shown.length > compared.length && <div className="mt-3 border-t border-line pt-3"><p className="text-[13px] text-soft">Not compared: the name does not say the kind of pass, or too few of those games sell it.</p>
            <ul className="mt-1">{shown.slice(compared.length).map((p, i) => <li key={i} className="flex items-baseline justify-between gap-3 py-1"><span className="min-w-0 truncate" title={p.name}>{p.name}</span><span className="num font-medium whitespace-nowrap">{robux(p.price)}</span></li>)}</ul></div>}
          {d.passes.length > SHOWN && <button type="button" className="ctl mt-1" aria-expanded={all} onClick={() => { sound.play(all ? "click" : "open"); setAll(!all); }}>{all ? "Show less" : `Show all ${d.passes.length}`}</button>}
        </>}
        {d.missing.length > 0 && <div className="mt-5 border-t border-line pt-4"><h3 className="font-semibold">Sold by {others}, not found here</h3>
          <ul className="mt-2">{d.missing.map((m) => <li key={m.kind} className="flex items-baseline justify-between gap-3 py-1.5"><span className="min-w-0"><span className="block font-medium">{m.label} <span className="num font-normal text-soft">in {Math.round(m.share)}% of them</span></span>
            <span className="block truncate text-[13px] text-soft">like {m.example.pass} in <Link href={`/games/${m.example.id}`} className="underline decoration-line underline-offset-3 hover:text-ink" onClick={() => sound.play("select")}>{m.example.name}</Link></span></span><span className="num text-right whitespace-nowrap">{fmtInt(m.low)}–{robux(m.high)}</span></li>)}</ul></div>}
        {d.at && <p className="mt-4 text-[13px] text-soft">Real prices, read {fmtAgo(d.at)}. The usual price is what half of those games ask, not what earns the most. We read the kind of a pass from its name, so some can be missed. More in <Link className="underline" href="/prices">Pass prices</Link>.</p>}
      </>}
    </section>
  );
}
