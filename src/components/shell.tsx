"use client";
import { Calculator, CaseSensitive, ChartColumn, Flame, Gamepad2, Hourglass, KeyRound, LayoutGrid, Menu, Radio, Rocket, Scale, Shapes, Star, Tag, Trophy, Users, Volume2, VolumeX } from "lucide-react";
import { motion, MotionConfig } from "framer-motion";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useSyncExternalStore, type ReactNode } from "react";
import { fmtAgo, fmtInt } from "@/lib/format";
import { useLive } from "@/lib/live-store";
import { sound } from "@/lib/sound";
import { Logo } from "./hero";
import { Palette } from "./palette";
import { useNow, useOverview } from "./providers";

type Item = readonly [href: string, label: string, icon: typeof Star];
const GROUPS: [string, Item[]][] = [
  ["Explore", [["/dashboard", "Overview", ChartColumn], ["/trending", "Trending", Flame], ["/live", "Live", Radio], ["/map", "Map", LayoutGrid], ["/games", "Games", Gamepad2], ["/creators", "Creators", Users], ["/charts", "Charts", Trophy]]],
  ["Analyze", [["/genres", "Genres", Shapes], ["/launches", "Launches", Rocket], ["/lifespan", "Lifespan", Hourglass], ["/names", "Names", CaseSensitive], ["/prices", "Pass prices", Tag], ["/compare", "Compare", Scale], ["/calculator", "Calculator", Calculator]]],
  ["Yours", [["/watchlist", "Watchlist", Star], ["/my-games", "My Games", KeyRound]]],
];
const MOBILE = ["/dashboard", "/live", "/games", "/watchlist"];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname(), { data } = useOverview();
  const items = (list: Item[], cls: string, marker?: string) => list.map(([href, label, Icon]) => (
    <Link key={href} href={href} onClick={() => sound.play("click")} aria-current={path.startsWith(href) ? "page" : undefined} className={cls}>{marker && path.startsWith(href) && <motion.span layoutId={marker} className="absolute inset-0 -z-10 rounded-lg bg-raise" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}<Icon className="size-[18px]" aria-hidden="true" />{label}</Link>
  ));
  return (
    <MotionConfig reducedMotion="user"><div className="ambient lg:grid lg:min-h-dvh lg:grid-cols-[216px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line px-3 py-5 lg:flex">
        <Link href="/" className="px-2 text-[17px]"><Logo /></Link>
        <nav aria-label="Main" className="mt-5 space-y-4 overflow-y-auto">{GROUPS.map(([title, list]) => <div key={title} className="space-y-0.5"><p className="px-3 pb-1 text-[12px] text-soft/80">{title}</p>{items(list, "relative isolate flex min-h-[34px] items-center gap-3 rounded-lg px-3 text-soft transition-colors hover:bg-panel hover:text-ink aria-[current=page]:text-ink", "nav")}</div>)}</nav>
        <div className="mt-auto space-y-4 px-3 pt-4"><SoundControl /><Freshness /></div>
      </aside>
      <div className="min-w-0 overflow-x-clip pb-20 lg:pb-0">
        <header className="flex items-center gap-3 border-b border-line px-4 py-3 lg:px-7">
          <Link href="/" className="lg:hidden" aria-label="Undertick home"><span className="grid size-8 place-items-center rounded-full border-2 border-white"><span className="size-3.5 rounded-full bg-white" /></span></Link>
          <Palette />
          <span className="ml-auto lg:hidden"><SoundControl compact /></span>
        </header>
        {data?.seed && <p role="status" className="num border-b border-line bg-raise px-4 py-2 lg:px-7">{data.seed.first ? "Preparing the catalog" : "Adding new games"}: {fmtInt(data.seed.done)} of {fmtInt(data.seed.total)}. {data.seed.first ? "This only happens on the first start." : "New readings start right after."}</p>}
        {data?.source && !data.source.ok && !data.seed && <p role="status" className="border-b border-line bg-raise px-4 py-2 lg:px-7"><b className="font-semibold">Roblox is not responding.</b> You are seeing the last saved values, and we keep trying. Details: {data.source.message}</p>}
        {children}
        <footer className="px-4 py-6 text-[13px] text-soft lg:px-7">Players, visits and prices come from public Roblox APIs. Revenue is always an estimate: Roblox does not publish what individual games earn. Undertick is not affiliated with Roblox Corporation.</footer>
      </div>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-ground lg:hidden">{items(GROUPS.flatMap(([, l]) => l).filter(([h]) => MOBILE.includes(h)), "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] text-soft aria-[current=page]:text-accent")}<More path={path} /></nav>
    </div></MotionConfig>
  );
}

/** Su telefono le pagine che non entrano nella barra stanno in un foglio. */
function More({ path }: { path: string }) {
  const sheet = useRef<HTMLDialogElement>(null), rest = GROUPS.flatMap(([, l]) => l).filter(([h]) => !MOBILE.includes(h));
  return <>
    <button type="button" onClick={() => { sheet.current?.showModal(); sound.play("open"); }} className={`flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${rest.some(([h]) => path.startsWith(h)) ? "text-accent" : "text-soft"}`}><Menu className="size-[18px]" aria-hidden="true" /><span className="text-[11px]">More</span></button>
    <dialog ref={sheet} aria-label="More pages" onClick={() => sheet.current?.close()} className="palette mx-4 mb-4 mt-auto w-auto max-w-none rounded-2xl border border-line bg-panel p-2 text-ink">{<span className="grid grid-cols-2 gap-1">{rest.map(([href, label, Icon]) => <Link key={href} href={href} onClick={() => sound.play("click")} aria-current={path.startsWith(href) ? "page" : undefined} className="flex min-h-12 items-center gap-3 rounded-lg px-3 aria-[current=page]:bg-raise"><Icon className="size-[18px]" aria-hidden="true" />{label}</Link>)}</span>}</dialog>
  </>;
}

function Freshness() {
  const { data } = useOverview();
  const now = useNow(), status = useLive((s) => s.status), lastAt = useLive((s) => s.lastAt);
  const last = Math.max(lastAt ?? 0, data?.lastSyncAt ? Date.parse(data.lastSyncAt) : 0);
  const late = now !== null && last > 0 && now - last > 5 * 60_000;
  const label = status === "lost" ? "Connection lost" : status === "connecting" ? "Connecting" : data?.seed ? (data.seed.first ? "Preparing the catalog" : "Adding new games") : !last ? "Waiting for first data" : late ? "Data is out of date" : "Live";
  const ok = status === "open" && last > 0 && !late;
  return (
    <p className="flex items-start gap-2.5"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${ok ? "live-dot bg-up" : "bg-warn"}`} />
      <span>{label}{last > 0 && now !== null && <span className="num block text-[13px] text-soft">read {fmtAgo(new Date(last).toISOString(), now)}</span>}</span></p>
  );
}

const SERVER_SOUND = { muted: false, volume: 0.3 };
function SoundControl({ compact }: { compact?: boolean }) {
  const s = useSyncExternalStore(sound.subscribe, sound.snapshot, () => SERVER_SOUND);
  const Icon = s.muted ? VolumeX : Volume2;
  return (
    <span className="flex items-center gap-2">
      <button type="button" className="ctl grid w-9 shrink-0 place-items-center !px-0" aria-pressed={s.muted} aria-label={s.muted ? "Turn sounds on" : "Turn sounds off"} title={s.muted ? "Turn sounds on" : "Turn sounds off"}
        onClick={() => { sound.setMuted(!s.muted); if (s.muted) sound.play("select"); }}><Icon className="size-4" aria-hidden="true" /></button>
      {!compact && <input type="range" min={0} max={100} value={s.muted ? 0 : Math.round(s.volume * 100)} aria-label="Sound volume" className="h-9 w-full min-w-0 accent-ink"
        onChange={(e) => sound.setVolume(Number(e.target.value) / 100)} onPointerUp={() => sound.play("select")} />}
    </span>
  );
}
