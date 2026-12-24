import type { Stretch } from "./steady.ts";

/** Numero mostrato da Roblox in un istante, secondo le nostre letture. Null prima della prima. */
export function valueAt(line: Stretch[], t: number): number | null {
  for (let i = line.length - 1; i >= 0; i--) if (line[i]![0] <= t) return line[i]![2];
  return null;
}

/**
 * Punti e scala per la finestra che finisce adesso. Con pochi dati la finestra parte dalla prima lettura, ma non scende sotto il minuto.
 * La scala non si stringe mai sotto lo 0,2% del valore: un'oscillazione minima non deve sembrare un crollo.
 */
export function view(line: Stretch[], until: number, now: number, ms: number) {
  const from = Math.max(now - ms, Math.min(line[0]![0], now - 60_000)), points: [t: number, playing: number][] = [];
  let tail = 0;
  line.forEach(([a, b, v], i) => {
    const last = i === line.length - 1, to = last ? Math.max(b, until) : b;
    if (to < from && line[i + 1] && line[i + 1]![0] < from) return; // tutto fuori, compreso il tratto verso il punto dopo
    points.push([a, v]);
    if (to > a) points.push([to, v]);
    if (last) tail = to > a ? 2 : 1;
  });
  const seen = [valueAt(line, from), ...points.filter(([t]) => t >= from).map((p) => p[1])].filter((v): v is number => v !== null);
  const min = Math.min(...seen), max = Math.max(...seen), room = Math.max(max - min, max * 0.002, 4), mid = (min + max) / 2;
  return { from, points, tail, min, max, lo: mid - room / 2, hi: mid + room / 2, end: line.at(-1)![2] };
}
