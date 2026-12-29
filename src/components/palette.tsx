"use client";
import { useQuery } from "@tanstack/react-query";
import { CornerDownLeft, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "@/lib/api-client";
import { fmtPlayers } from "@/lib/format";
import { sound } from "@/lib/sound";
import { creatorHref } from "@/lib/studio";
import type { CreatorPage, ExplorerPage } from "@/lib/types";
import { GameIcon } from "./bits";

type Hit = { key: string; label: string; note: string; href: string; icon?: { id: number; name: string; icon: string | null } };
const PAGES: Hit[] = [["Overview", "/dashboard"], ["Trending games", "/trending"], ["Live wall", "/live"], ["Map", "/map"], ["Games", "/games"], ["Highest estimated revenue", "/games?sort=revenue"], ["Most earned since release", "/games?sort=earned"], ["Rising games", "/games?sort=delta"], ["Released in the last 30 days", "/games?age=new"], ["Creators", "/creators"], ["Roblox charts", "/charts"], ["Genres", "/genres"], ["Launches, how new games start", "/launches"], ["Lifespan, how long games last", "/lifespan"], ["Name check for a new game", "/names"], ["Game pass prices", "/prices"], ["Compare games", "/compare"], ["Revenue calculator", "/calculator"], ["Watchlist", "/watchlist"], ["My Games", "/my-games"]]
  .map(([label, href]) => ({ key: href!, label: label!, note: "Page", href: href! }));

/** Ricerca rapida: Ctrl+K da qualsiasi pagina, frecce per scegliere, Invio per aprire. */
export function Palette() {
  const box = useRef<HTMLDialogElement>(null), router = useRouter();
  const [open, setOpen] = useState(false), [q, setQ] = useState(""), [term, setTerm] = useState(""), [at, setAt] = useState(0), [entered, setEntered] = useState(false);
  const show = () => { if (box.current?.open) return; setQ(""); setTerm(""); setAt(0); setEntered(false); setOpen(true); box.current?.showModal(); sound.play("open"); };
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      const typing = (e.target as Element | null)?.closest?.("input, textarea, select");
      if ((e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); show(); }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, []);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 160); return () => clearTimeout(t); }, [q]);
  const on = open && term.length > 1, enc = encodeURIComponent(term);
  const games = useQuery({ queryKey: ["palette", term], enabled: on, queryFn: () => api<ExplorerPage>(`/api/explorer?limit=7&q=${enc}`) });
  const people = useQuery({ queryKey: ["palette-creators", term], enabled: on, queryFn: () => api<CreatorPage>(`/api/creators?limit=3&q=${enc}`) });
  const waiting = q.trim() !== term || (on && (games.isPending || people.isPending));
  // Le pagine il cui nome comincia così vanno in cima, quelle che lo contengono dopo i giochi.
  const word = term.toLowerCase(), named = term.length < 3 ? [] : PAGES.filter((p) => ` ${p.label.toLowerCase()}`.includes(` ${word}`)), first = named.filter((p) => p.label.toLowerCase().startsWith(word)).slice(0, 2);
  const hits: Hit[] = term.length < 2 ? PAGES : [
    ...first,
    ...(games.data?.rows ?? []).map((g) => ({ key: `g${g.id}`, label: g.name, note: fmtPlayers(g.playing), href: `/games/${g.id}`, icon: g })),
    ...(people.data?.rows ?? []).map((c) => ({ key: `c${c.type}${c.id}`, label: c.name, note: `Creator, ${c.games} ${c.games === 1 ? "game" : "games"}`, href: creatorHref(c), icon: c.top })),
    ...named.filter((p) => !first.includes(p)).slice(0, 2),
    { key: "all", label: `All results for “${term}”`, note: waiting ? "Searching" : "Games", href: `/games?q=${enc}` },
  ];
  const pick = Math.min(at, hits.length - 1);
  const go = (h: Hit | undefined) => { if (!h) return; sound.play("select"); box.current?.close(); router.push(h.href); };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((pick + (e.key === "ArrowDown" ? 1 : hits.length - 1)) % hits.length); }
    else if (e.key === "Enter") { e.preventDefault(); if (q.trim() === term && (!waiting || pick > 0 || first.length)) go(hits[pick]); else if (q.trim().length > 1) setEntered(true); else if (q.trim()) go({ key: "", label: "", note: "", href: `/games?q=${encodeURIComponent(q.trim())}` }); }
  };
  // Invio premuto prima dei risultati: si apre il primo appena arriva, non l'elenco generico.
  useEffect(() => { if (open && entered && !waiting) { setEntered(false); go(hits[pick]); } }, [open, entered, waiting]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <button type="button" onClick={show} className="ctl flex w-full max-w-md items-center gap-2.5 text-left text-soft"><Search className="size-4" aria-hidden="true" /><span className="flex-1 truncate">Search games and creators</span><kbd className="hidden rounded border border-line px-1.5 text-[12px] sm:inline">Ctrl K</kbd></button>
    <dialog ref={box} onClose={() => setOpen(box.current?.open ?? false)} onClick={(e) => { if (e.target === e.currentTarget) box.current?.close(); }} aria-label="Quick search" className="palette mx-auto mt-[12vh] w-[min(620px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-panel p-0 text-ink shadow-[0_24px_80px_rgb(0_0_0/.6)]">
      {open && <>
        <div className="flex items-center gap-3 border-b border-line px-4"><Search className="size-[18px] text-soft" aria-hidden="true" />
          <input autoFocus value={q} maxLength={80} onChange={(e) => { setQ(e.target.value); setAt(0); setEntered(false); }} onKeyDown={keys} role="combobox" aria-expanded="true" aria-controls="hits" aria-activedescendant={`hit-${pick}`} aria-label="Search games and creators" placeholder="Game, creator or ID" className="h-14 w-full bg-transparent text-[16px] !outline-none placeholder:text-soft" /></div>
        <ul id="hits" role="listbox" aria-label="Results" className="max-h-[52vh] overflow-y-auto p-2">
          {hits.map((h, i) => <li key={h.key} id={`hit-${i}`} role="option" aria-selected={i === pick} onPointerMove={() => setAt(i)} onClick={() => go(h)} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 aria-selected:bg-raise">
            {h.icon && <GameIcon g={h.icon} size={28} />}<span className="min-w-0 flex-1 truncate">{h.label}</span><span className="num text-[13px] text-soft">{h.note}</span>{i === pick && <CornerDownLeft className="size-3.5 text-soft" aria-hidden="true" />}</li>)}
        </ul>
      </>}
    </dialog>
  </>;
}
