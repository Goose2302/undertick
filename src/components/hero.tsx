"use client";
import { ArrowRight, ArrowUpRight, Menu, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api-client";
import { fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import type { ExplorerPage } from "@/lib/types";
import { GameIcon, Playing } from "./bits";
import { Count } from "./fx";
import { useOverview } from "./providers";
import { ShinyText } from "./shiny-text";

const LINKS = [["/", "Home"], ["/dashboard", "Overview"], ["/games", "Games"], ["/live", "Live"], ["/map", "Map"], ["/genres", "Genres"], ["/my-games", "My Games"]] as const;

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2.5 font-semibold tracking-tight text-white ${className}`}>
      <span className="grid size-7 place-items-center rounded-full border-2 border-white"><span className="size-3 rounded-full bg-white" /></span>Undertick
    </span>
  );
}

/** I giochi più giocati adesso, con l'ultimo numero letto. La seconda copia serve solo a chiudere il giro. */
function Marquee() {
  const { data } = useQuery({ queryKey: ["hero-top"], queryFn: () => api<ExplorerPage>("/api/explorer?limit=24"), refetchInterval: 60_000 });
  if (!data?.rows.length) return <div className="absolute inset-x-0 bottom-5 h-14" />;
  const strip = (copy: boolean) => data.rows.map((g) => <Link key={g.id} href={`/games/${g.id}`} tabIndex={copy ? -1 : undefined} aria-hidden={copy || undefined} className="mr-3 flex w-56 shrink-0 items-center gap-3 rounded-xl border border-white/10 bg-black/45 p-2 text-white backdrop-blur-md transition-colors hover:border-white/40"><GameIcon g={g} size={40} /><span className="min-w-0"><span className="block truncate text-[13px] font-medium">{g.name}</span><span className="num block text-[13px] text-white/70"><Playing g={g} /> playing</span></span></Link>);
  return <div className="marquee absolute inset-x-0 bottom-5 z-10 animate-rise" aria-label="Most played games right now"><div>{strip(false)}{strip(true)}</div></div>;
}

export function Hero() {
  const { data } = useOverview();
  const [open, setOpen] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    // Chi ha chiesto meno movimento vede il primo fotogramma, fermo.
    const m = matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => { if (m.matches) video.current?.pause(); else void video.current?.play().catch(() => {}); };
    apply(); m.addEventListener("change", apply);
    return () => m.removeEventListener("change", apply);
  }, []);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc);
  }, [open]);
  const link = "flex items-center gap-1 text-sm text-white/80 transition-colors hover:text-white";
  return (
    <section className="relative h-dvh min-h-[600px] w-full overflow-hidden bg-black font-sans">
      <video ref={video} className="absolute inset-0 size-full object-cover" src="/hero.mp4" poster="/hero.jpg" autoPlay loop muted playsInline aria-hidden="true" />
      <div className="absolute inset-0 bg-black/20" />
      <div className="relative z-10 mx-auto flex h-full max-w-7xl flex-col px-4 sm:px-6 lg:px-8">
        <header className="flex items-center justify-between py-5 md:py-6">
          <Link href="/" className="text-lg"><Logo /></Link>
          <nav aria-label="Main" className="hidden items-center gap-7 rounded-full border border-gray-700 px-7 py-3 lg:flex">
            {LINKS.map(([href, label]) => <Link key={label} href={href} className={link} aria-current={href === "/" ? "page" : undefined}>{label}{label === "My Games" && <ArrowUpRight className="size-4" aria-hidden="true" />}</Link>)}
          </nav>
          <button type="button" className="grid size-11 place-items-center rounded-full text-white lg:hidden" aria-expanded={open} aria-controls="menu" aria-label={open ? "Close menu" : "Open menu"} onClick={() => { sound.play("click"); setOpen(!open); }}>{open ? <X /> : <Menu />}</button>
        </header>
        {open && (
          <nav id="menu" aria-label="Main" className="absolute inset-x-4 top-20 z-20 animate-rise rounded-2xl border border-gray-700 bg-black p-3 sm:inset-x-6 lg:hidden">
            {LINKS.map(([href, label]) => <Link key={label} href={href} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-1 rounded-lg px-3 text-white/80 transition-colors hover:bg-gray-900 hover:text-white">{label}{label === "My Games" && <ArrowUpRight className="size-4" aria-hidden="true" />}</Link>)}
          </nav>
        )}
        <div className="mt-4 flex flex-col gap-5 text-sm text-white/80 md:text-base lg:mt-8 lg:flex-row lg:items-start lg:justify-between">
          <p className="max-w-md">Players, visits, prices and estimated revenue for every Roblox game we can find, from empty ones to those with hundreds of thousands of people.</p>
          <p className="num min-h-[1.5em] lg:text-right">{data?.games ? <><Count value={data.games} format={fmtInt} /> real games in the catalog</> : ""}</p>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center pb-10 text-center">
          <p className="num mb-5 min-h-[1.5em] text-xs uppercase tracking-tight text-white/80 md:text-sm">{data?.ccu ? <><Count value={data.ccu} format={fmtInt} /> players at the last reading</> : ""}</p>
          <h1 className="text-5xl font-medium leading-[0.85] tracking-tighter text-white drop-shadow-[0_2px_28px_rgb(0_0_0/.6)] sm:text-6xl md:text-7xl lg:text-8xl xl:text-9xl">
            <span className="block">Know</span>{" "}
            <ShinyText text="every game." className="pb-[0.2em]" />
          </h1>
          <Link href="/dashboard" onClick={() => sound.play("select")} className="group mt-6 inline-flex items-center gap-2 rounded-full bg-black px-6 py-3 text-white transition-colors hover:bg-gray-900 md:mt-8 md:px-8 md:py-4">
            Open the dashboard<ArrowRight className="size-5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        </div>
      </div>
      <Marquee />
    </section>
  );
}
