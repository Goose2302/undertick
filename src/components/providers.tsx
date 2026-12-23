"use client";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Star, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { useLive, type Toast } from "@/lib/live-store";
import { fmtDec, fmtInt } from "@/lib/format";
import { sound } from "@/lib/sound";
import type { LiveMessage, Overview } from "@/lib/types";
import { useWatch } from "@/lib/watch";
import { PointerFx, usePanelGlow } from "./fx";

export function useNow(ms = 1000) {
  const [now, set] = useState<number | null>(null); // null sul server: evita differenze di idratazione
  useEffect(() => { set(Date.now()); const t = setInterval(() => set(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export const useOverview = () => useQuery({ queryKey: ["overview"], queryFn: () => api<Overview>("/api/overview"), refetchInterval: (q) => (q.state.data?.seed || !q.state.data?.games ? 3000 : 20_000) });

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false } } }));
  usePanelGlow();
  useEffect(() => { useWatch.getState().load(); return sound.init(); }, []);
  useEffect(() => {
    const es = new EventSource("/api/stream");
    const { apply, push, setStatus } = useLive.getState();
    es.onopen = () => setStatus("open");
    es.onerror = () => setStatus("lost"); // EventSource si ricollega da solo
    es.onmessage = (e) => {
      const m = JSON.parse(e.data as string) as LiveMessage;
      apply(m);
      if (m.type === "breakout") {
        push({ key: `b${m.id}`, id: m.id, title: m.name, text: `${fmtInt(m.playing)} players, ${fmtDec(m.ratio)} times its 24-hour average`, watched: false });
        sound.play("breakout");
      } else {
        const alerts = useWatch.getState().check(m.rows, m.at);
        for (const a of alerts) push({ key: a.key, id: a.id, title: a.name, text: a.text, watched: true });
        if (alerts.length) sound.play("alert");
        if (document.hidden && useWatch.getState().desktop && typeof Notification !== "undefined" && Notification.permission === "granted")
          for (const a of alerts.slice(0, 3)) try { new Notification(a.name, { body: a.text, tag: String(a.id) }); } catch { /* alcuni browser mobili non le permettono */ }
      }
    };
    return () => es.close();
  }, []);
  return <QueryClientProvider client={client}>{children}<PointerFx /><Toasts /></QueryClientProvider>;
}

function Toasts() {
  const toasts = useLive((s) => s.toasts);
  return <div aria-live="polite" className="fixed inset-x-4 bottom-20 z-30 space-y-2 sm:left-auto sm:w-96 lg:bottom-4">{toasts.map((t) => <ToastCard key={t.key} t={t} />)}</div>;
}
function ToastCard({ t }: { t: Toast }) {
  const dismiss = useLive((s) => s.dismiss), close = () => dismiss(t.key);
  useEffect(() => { const h = setTimeout(() => dismiss(t.key), 12_000); return () => clearTimeout(h); }, [t.key, dismiss]);
  return (
    <div className="flex animate-rise items-center gap-3 rounded-xl border border-line bg-raise p-3 shadow-[0_8px_30px_rgb(0_0_0/.5)]">
      {t.watched ? <Star className="size-4 shrink-0 fill-warn text-warn" aria-hidden="true" /> : <TrendingUp className="size-4 shrink-0 text-up" aria-hidden="true" />}
      <div className="min-w-0 flex-1"><b className="block truncate font-semibold">{t.title}</b><span className="num text-[13px] text-soft">{t.text}</span></div>
      <Link href={`/games/${t.id}`} onClick={close} className="ctl inline-flex items-center">Open</Link>
      <button type="button" onClick={close} aria-label="Dismiss" className="p-1 text-soft hover:text-ink"><X className="size-4" /></button>
    </div>
  );
}
