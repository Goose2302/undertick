const LOCALE = "en-US";
const int = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 0, useGrouping: true });
const dec = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });
export const DASH = "–";

export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined ? DASH : int.format(v));
/** 1.234 → 1,2k. Forma compatta con unità uguali a quelle usate nella community Roblox. */
export function fmtCompact(v: number | null | undefined): string {
  if (v === null || v === undefined) return DASH;
  const a = Math.abs(v);
  // La soglia tiene conto dell'arrotondamento: 999.950 è 1M, non 1.000k.
  for (const [n, u] of [[1e9, "B"], [1e6, "M"], [1e3, "k"]] as const) if (a >= n * 0.9995) return (a / n >= 100 ? int : dec).format(v / n) + u;
  return int.format(v);
}
export const fmtPlayers = (v: number | null | undefined) => `${fmtCompact(v)} ${v === 1 ? "player" : "players"}`;
/** Dollari in forma compatta. Sotto un dollaro la stima non distingue tra pochi centesimi. */
export function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined) return DASH;
  if (v === 0) return "$0";
  return v < 1 ? "<$1" : `$${fmtCompact(v)}`;
}
export function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined) return DASH;
  if (v >= 1000) return `×${dec.format(v / 100 + 1)}`;
  const r = Math.abs(v) >= 100 ? int.format(v) : dec.format(v);
  // Uno scarto troppo piccolo per una cifra decimale non è zero, e "-0%" non si può leggere.
  if (v !== 0 && Math.abs(v) < 0.05) return "under 0.1%";
  return `${v > 0 ? "+" : ""}${r}%`;
}
export const fmtDec = (v: number | null | undefined) => (v === null || v === undefined ? DASH : dec.format(v));
/** Conteggi stimati: decimali solo quando sono pochi. */
export const fmtRate = (v: number) => (v === 0 ? "0" : v < 0.1 ? "under 0.1" : v < 10 ? dec.format(v) : v < 1000 ? int.format(v) : fmtCompact(v));
export function fmtAgo(iso: string | null, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return fmtSpan(s) + " ago";
}
export function fmtSpan(sec: number): string {
  const d = sec / 86_400;
  if (d < 1) return `${Math.max(1, Math.round(sec / 3600))}h`;
  if (d < 60) return `${Math.floor(d)}d`;
  if (d < 730) return `${Math.floor(d / 30.4)} mo`;
  return `${Math.floor(d / 365)} yr`;
}
export const fmtAge = (iso: string | null) => (iso ? fmtSpan((Date.now() - Date.parse(iso)) / 1000) : DASH);
/** Quando c'è stato un picco: un giorno, un anno intero o un periodo. Le date sono giorni di calendario, senza fuso orario. */
export function fmtPeriod(since: string, until: string): string {
  const day = (d: string) => new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  if (since === until) return day(since);
  const year = since.slice(0, 4);
  return since === `${year}-01-01` && until === `${year}-12-31` ? `during ${year}` : `between ${day(since)} and ${day(until)}`;
}
export const fmtDate = (iso: string | number) => new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
export const fmtStamp = (ms: number) => new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
