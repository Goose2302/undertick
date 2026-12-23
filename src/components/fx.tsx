"use client";
import { Star } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useWatch } from "@/lib/watch";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Un solo ascoltatore per tutta l'app: dice al pannello sotto il puntatore dove accendere il bordo. */
export function usePanelGlow() {
  useEffect(() => {
    if (!matchMedia("(hover: hover)").matches) return;
    const move = (e: PointerEvent) => {
      const p = (e.target as Element | null)?.closest?.<HTMLElement>(".panel");
      if (!p) return;
      const r = p.getBoundingClientRect();
      p.style.setProperty("--mx", `${e.clientX - r.left}px`); p.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", move, { passive: true });
    return () => document.removeEventListener("pointermove", move);
  }, []);
}

/** Numero che scorre fino al valore nuovo. Chi legge con uno screen reader riceve solo quello finale. */
export function Count({ value, format }: { value: number; format: (v: number) => string }) {
  const [shown, setShown] = useState(value), from = useRef(0);
  useEffect(() => {
    const start = from.current;
    if (calm() || start === value) { from.current = value; setShown(value); return; }
    let raf = 0;
    const t0 = performance.now(), ms = start === 0 ? 900 : 600;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), v = start + (value - start) * (1 - (1 - k) ** 4);
      from.current = v; setShown(v);
      if (k < 1) raf = requestAnimationFrame(step); else { from.current = value; setShown(value); }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <><span aria-hidden="true">{format(shown)}</span><span className="sr-only">{format(value)}</span></>;
}

export function StarButton({ g, label }: { g: { id: number; name: string; playing: number | null }; label?: boolean }) {
  const on = useWatch((s) => !!s.games[g.id]), toggle = useWatch((s) => s.toggle);
  const [burst, setBurst] = useState(0);
  const text = on ? `Remove ${g.name} from watchlist` : `Add ${g.name} to watchlist`;
  return (
    <button type="button" aria-pressed={on} aria-label={text} title={on ? "Remove from watchlist" : "Add to watchlist"} onClick={() => { if (toggle(g)) setBurst(Date.now()); }}
      className={`relative z-10 inline-flex items-center justify-center gap-2 ${label ? "ctl" : "size-9 rounded-lg text-soft transition-colors hover:bg-raise hover:text-ink"} ${on ? "star-on" : ""}`}>
      <Star className={`size-4 ${on ? "fill-warn text-warn" : ""}`} aria-hidden="true" />{label && (on ? "Watching" : "Watch")}
      {on && burst > 0 && <span key={burst} aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} className="spark" style={{ "--a": `${i * 45}deg` } as React.CSSProperties} />)}</span>}
    </button>
  );
}

/** Luce che insegue il puntatore dietro alle pagine, e un anello dove si preme un comando. */
export function PointerFx() {
  const light = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (calm() || !matchMedia("(hover: hover)").matches) return;
    let x = innerWidth / 2, y = innerHeight / 3, tx = x, ty = y, raf = 0;
    const draw = () => {
      x += (tx - x) * 0.09; y += (ty - y) * 0.09;
      if (light.current) light.current.style.transform = `translate3d(${x - 450}px, ${y - 450}px, 0)`;
      raf = Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(draw) : 0; // fermo il mouse, fermo il ciclo
    };
    const move = (e: PointerEvent) => { tx = e.clientX; ty = e.clientY; if (light.current) light.current.style.opacity = "1"; if (!raf) raf = requestAnimationFrame(draw); };
    const press = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.("button, a, [role=option]")) return;
      const ring = document.createElement("span");
      ring.className = "press-ring"; ring.style.left = `${e.clientX}px`; ring.style.top = `${e.clientY}px`; ring.setAttribute("aria-hidden", "true");
      ring.addEventListener("animationend", () => ring.remove());
      document.body.append(ring);
    };
    addEventListener("pointermove", move, { passive: true }); addEventListener("pointerdown", press, { passive: true });
    return () => { cancelAnimationFrame(raf); removeEventListener("pointermove", move); removeEventListener("pointerdown", press); };
  }, []);
  return <div ref={light} aria-hidden="true" className="pointer-light" />;
}

/** Copertina del gioco sfocata dietro al titolo: dà a ogni scheda il colore del suo gioco. */
export function Backdrop({ src }: { src: string | null }) {
  return src ? <div aria-hidden="true" className="backdrop"><img src={src} alt="" /></div> : null;
}

/** Inclina il contenuto verso il puntatore, con un riflesso che lo segue. */
export function Tilt({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || calm()) return;
    const r = box.current!.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, s = box.current!.style;
    s.setProperty("--rx", `${(0.5 - y) * 26}deg`); s.setProperty("--ry", `${(x - 0.5) * 26}deg`); s.setProperty("--gx", `${x * 100}%`); s.setProperty("--gy", `${y * 100}%`);
  };
  const leave = () => { box.current!.style.setProperty("--rx", "0deg"); box.current!.style.setProperty("--ry", "0deg"); };
  return <span ref={box} className="tilt" onPointerMove={move} onPointerLeave={leave}><span>{children}</span></span>;
}
