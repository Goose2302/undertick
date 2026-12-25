"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api-client";
import { fmtAgo, fmtCompact, fmtDec, fmtInt, fmtPct, fmtUsd } from "@/lib/format";
import { DEVEX_RATE } from "@/lib/revenue";
import type { ExplorerRow } from "@/lib/types";
import type { OfficialMetric, OfficialReport } from "@/server/opencloud/metrics";
import { RealSales } from "./sales";
import { Delta, GameIcon, Spark } from "./bits";

type Pair = { me: number | null; median: number | null };
type Detail = { official: OfficialReport; peers: { peers: number; ccu: Pair; like: Pair; d30: Pair } | null; benchmark: Record<"d1" | "d7" | "d30" | "session", { median: number; top: number }> & { source: string } };
type Mine = { link: { keyName: string; userId: number; createdAt: string } | null; games: ExplorerRow[] };

export function MyGames() {
  const mine = useQuery({ queryKey: ["my"], queryFn: () => api<Mine>("/api/my/games"), refetchInterval: 60_000 });
  if (mine.isPending) return <main className="min-h-[60vh] p-6 text-soft" aria-busy="true">Loading your games</main>;
  if (mine.isError) return <main className="min-h-[60vh] p-6"><b>This page did not load.</b> {mine.error.message}. <button type="button" className="underline" onClick={() => void mine.refetch()}>Try again</button></main>;
  return mine.data.link ? <Dashboard data={mine.data} /> : <Connect />;
}

function Connect() {
  const qc = useQueryClient();
  const [key, setKey] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const cookie = /_\|WARNING|DO-NOT-SHARE-THIS|ROBLOSECURITY/i.test(key);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try {
      const r = await api<{ extraScopes: string[] }>("/api/my/link", { method: "POST", body: { apiKey: key } });
      setKey("");
      qc.setQueryData(["my-extra"], r.extraScopes);
      await qc.invalidateQueries({ queryKey: ["my"] });
    } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <main className="mx-auto grid max-w-6xl gap-x-14 gap-y-8 px-4 py-10 lg:px-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <h1 className="max-w-lg text-[36px] font-semibold leading-[1.08] tracking-tight" >Connect your games with a read-only key</h1>
        <p className="mt-4 max-w-lg text-[17px] text-soft">See official active users, retention, sales and income next to similar games in the catalog.</p>
        <form onSubmit={(e) => void submit(e)} className="mt-7 max-w-lg">
          <label htmlFor="key" className="block font-medium">Open Cloud API key</label>
          <input id="key" type="password" autoComplete="off" spellCheck={false} required minLength={4} value={key} onChange={(e) => setKey(e.target.value)} aria-describedby="key-help" aria-invalid={cookie} className="ctl mt-1.5 !min-h-12 w-full" />
          <p id="key-help" className={`mt-1.5 text-[14px] ${cookie ? "text-down" : "text-soft"}`}>{cookie ? "This is the .ROBLOSECURITY cookie. Delete it from here: it gives full access to your account and we do not need it." : "We encrypt it on the server and delete it when you disconnect. It never goes back to the browser."}</p>
          <button type="submit" disabled={busy || cookie || key.trim().length < 4} className="ctl mt-4 !min-h-12 primary !px-6">{busy ? "Checking the key" : "Connect"}</button>
          {error && <p role="alert" className="mt-3 text-down">{error}</p>}
        </form>
      </div>
      <div className="panel p-6">
        <h2 className="text-[19px] font-semibold">Create the key on Roblox</h2>
        <ol className="mt-3 list-decimal space-y-3 pl-5 marker:text-soft">
          <li>Open <a className="underline" href="https://create.roblox.com/dashboard/credentials" target="_blank" rel="noreferrer">API Keys in the Creator Hub</a> and create a new key.</li>
          <li>Add the <b>universe-analytics</b> system with only the <b>universe.analytics:read</b> permission.</li>
          <li>Limit the key to the games you want to see here.</li>
          <li>Copy the key and paste it on this page.</li>
        </ol>
        <h2 className="mt-7 text-[19px] font-semibold">What we never ask for</h2>
        <p className="mt-2 text-soft">Your .ROBLOSECURITY cookie, your password or write permissions. Roblox OAuth sign-in does not include analytics or the list of your games today, which is why a key is needed.</p>
      </div>
    </main>
  );
}

function Dashboard({ data }: { data: Mine }) {
  const qc = useQueryClient();
  const [picked, setPicked] = useState<number | null>(null), [add, setAdd] = useState(""), [msg, setMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const game = data.games.find((g) => g.id === picked) ?? data.games[0];
  const extra = qc.getQueryData<string[]>(["my-extra"]) ?? [];
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setMsg(null); try { await fn(); await qc.invalidateQueries({ queryKey: ["my"] }); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); } };
  return (
    <main className="px-4 py-5 lg:px-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-[24px] font-semibold tracking-tight leading-tight">My Games</h1><p className="text-[14px] text-soft">Key “{data.link!.keyName}”, Roblox user {data.link!.userId}</p></div>
        <div className="flex flex-wrap gap-2">
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await api("/api/my/games", { method: "POST", body: { universeId: add } }); setAdd(""); }); }}>
            <input className="ctl w-44" inputMode="numeric" pattern="\d+" required placeholder="Universe ID" aria-label="Universe ID to add" value={add} onChange={(e) => setAdd(e.target.value)} /><button type="submit" className="ctl" disabled={busy}>Add game</button>
          </form>
          <button type="button" className="ctl" disabled={busy} onClick={() => void act(async () => { await api("/api/my/link", { method: "DELETE" }); qc.removeQueries({ queryKey: ["mine"] }); })}>Disconnect and delete the key</button>
        </div>
      </div>
      {msg && <p role="alert" className="mt-3 text-down">{msg}</p>}
      {extra.length > 0 && <p className="mt-3 rounded-md bg-warn px-3 py-2 text-ground">This key has permissions it does not need: {extra.join(", ")}. Create one with only universe.analytics:read.</p>}
      {!game ? <p className="mt-6 panel p-6"><b className="block text-[17px]">No public games found</b><span className="text-soft">Add a private or group game with its Universe ID, which you can find in the Creator Hub overview.</span></p> : (
        <div className="mt-5 grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <ul className="flex gap-2 overflow-x-auto lg:block lg:space-y-1.5">
            {data.games.map((g) => (
              <li key={g.id} className="shrink-0"><button type="button" aria-pressed={g.id === game.id} onClick={() => setPicked(g.id)} className="ctl flex w-64 items-center gap-3 !p-2.5 text-left lg:w-full">
                <GameIcon g={g} /><span className="min-w-0 flex-1"><b className="block truncate font-medium">{g.name}</b><span className="num text-[14px]">{fmtInt(g.playing)} {g.playing === 1 ? "player" : "players"}</span></span>
              </button></li>
            ))}
          </ul>
          <GameReport key={game.id} g={game} />
        </div>
      )}
    </main>
  );
}

const show = (m: OfficialMetric) => m.value === null ? "–" : m.unit === "robux" ? `${m.value < 100 ? fmtDec(m.value) : fmtCompact(m.value)} R$` : m.unit === "percent" ? `${fmtDec(m.value)}%` : m.unit === "minutes" ? `${fmtDec(m.value)} min` : m.unit === "raw" ? m.value.toLocaleString("en-US", { maximumFractionDigits: 4 }) : fmtCompact(m.value);

function GameReport({ g }: { g: ExplorerRow }) {
  const d = useQuery({ queryKey: ["mine", g.id], queryFn: () => api<Detail>(`/api/my/games/${g.id}`), staleTime: 30 * 60_000 });
  if (d.isPending) return <div className="h-96 panel p-5 text-soft" aria-busy="true">Reading official metrics from Roblox. The first time can take a minute.</div>;
  if (d.isError) return <div className="panel p-5"><b>Official metrics are not available.</b> {d.error.message}. <button type="button" className="underline" onClick={() => void d.refetch()}>Try again</button></div>;
  const { official: o, peers, benchmark: b } = d.data, m = o.metrics;
  // Il modello pubblico stima dollari per il creator: l'incasso ufficiale in Robux va convertito con lo stesso cambio.
  const real = o.revenue7 === null ? null : o.revenue7 * DEVEX_RATE;
  const inRange = g.rev && real !== null ? real >= g.rev.low && real <= g.rev.high : null;
  const bench: Partial<Record<string, { median: number; top: number }>> = { d1: b.d1, d7: b.d7, d30: b.d30, session: b.session };
  return (
    <div className="space-y-4">
      <section className="panel">
        <header className="flex flex-wrap items-baseline justify-between gap-2 px-4 pt-4"><h2 className="text-[19px] font-semibold">Official metrics</h2><span className="text-[14px] text-soft">Open Cloud, average of the last 7 available days, read {fmtAgo(o.fetchedAt)}</span></header>
        <div className="mt-2 grid sm:grid-cols-2 2xl:grid-cols-4">
          {(Object.keys(m) as (keyof typeof m)[]).map((k) => {
            const x = m[k], c = bench[k];
            return (
              <div key={k} className="border-t border-line p-4">
                <h3 className="text-[14px] text-soft">{x.label}</h3>
                <div className="mt-1 flex items-end justify-between gap-2"><span className="num text-[26px] font-semibold leading-none">{show(x)}</span>{x.series.length > 2 && <Spark data={x.series.map((p) => p.v)} w={110} h={32} />}</div>
                <p className="num mt-2 text-[13px] text-soft">{x.note ?? (c && x.unit !== "raw" ? `Median of large games ${fmtDec(c.median)}${k === "session" ? " min" : "%"}, top 1% ${fmtDec(c.top)}${k === "session" ? " min" : "%"}` : k === "revenue" && x.value !== null ? `About $${fmtCompact(x.value * DEVEX_RATE)} at the standard DevEx rate` : "")}</p>
              </div>
            );
          })}
        </div>
      </section>
      <RealSales id={g.id} name={g.name} />
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="panel p-4">
          <h2 className="font-semibold">Model against real income</h2>
          {real === null || !g.rev ? <p className="mt-2 text-[14px] text-soft">The comparison appears when both the official income and a public estimate exist.</p> : (<>
            <p className="num mt-2 text-[17px]">Real <b>{fmtUsd(real)}</b> per day, estimate {fmtUsd(g.rev.low)}–{fmtUsd(g.rev.high)}</p>
            <p className="mt-2 text-[14px] text-soft">{inRange ? "The real value falls inside the public range." : "The real value falls outside the public range: the model is not reliable for this game."}{g.rev.mid > 0 && ` You earn ${fmtDec(real / g.rev.mid)} times the middle of the estimate.`}</p>
          </>)}
        </section>
        <section className="panel p-4">
          <h2 className="font-semibold">Against similar games</h2>
          {!peers || peers.peers < 5 ? <p className="mt-2 text-[14px] text-soft">This needs at least 5 games of the same genre and size in the catalog. Right now there are {peers?.peers ?? 0}.</p> : (<>
            <table className="num mt-2 w-full text-[15px]"><thead className="text-left text-[13px] text-soft"><tr><th className="font-normal">Public data</th><th className="text-right font-normal">You</th><th className="text-right font-normal">Median</th></tr></thead><tbody>
              <tr><td className="py-1">Average players 24h</td><td className="text-right font-semibold">{fmtCompact(peers.ccu.me)}</td><td className="text-right">{fmtCompact(peers.ccu.median)}</td></tr>
              <tr><td className="py-1">Likes</td><td className="text-right font-semibold">{fmtDec(peers.like.me)}%</td><td className="text-right">{fmtDec(peers.like.median)}%</td></tr>
              <tr><td className="py-1">30d change</td><td className="text-right"><Delta v={peers.d30.me} /></td><td className="text-right">{fmtPct(peers.d30.median)}</td></tr></tbody></table>
            <p className="mt-2 text-[13px] text-soft">{peers.peers} games, {g.genre ?? "same genre"}, with between a tenth and ten times your players.</p></>)}
        </section>
        <section className="panel p-4">
          <h2 className="font-semibold">Where they play</h2>
          {!o.platforms.length ? <p className="mt-2 text-[14px] text-soft">Roblox did not return the platform breakdown.</p>
            : <ul className="num mt-2 space-y-2">{o.platforms.map((p) => <li key={p.name}><span className="flex justify-between text-[14px]"><span>{p.name}</span><b>{fmtDec(p.share)}%</b></span><span className="mt-1 block h-2 bg-raise"><span className="block h-full rounded-r bg-[#3a9fd4]" style={{ width: `${p.share}%` }} /></span></li>)}</ul>}
        </section>
      </div>
      <p className="text-[13px] text-soft">Retention and session medians: <a className="underline" href={b.source} target="_blank" rel="noreferrer">GameAnalytics, games with over 1 million monthly users</a>. They do not describe small games.</p>
    </div>
  );
}
