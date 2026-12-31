type Dot = [ms: number, value: number];
type Cut = [ms: number, value: number | null][];
/** I giochi con giocatori si leggono almeno ogni 6 ore: con 18 ore vuote le letture mancano davvero. */
const LONGEST = 18 * 3_600_000;

/**
 * Separa le letture vicine dai vuoti, per esempio i giorni a Undertick chiuso: lì una linea piena sembrerebbe un andamento letto.
 * Un gioco piccolo si legge di rado, quindi un vuoto si misura anche sul suo ritmo.
 */
export function splitGaps(data: Dot[], bucketMs: number): { line: Cut; gaps: Cut } {
  const steps = data.slice(1).map((p, i) => p[0] - data[i]![0]).sort((a, b) => a - b), usual = steps[steps.length >> 1] ?? 0;
  const limit = Math.max(bucketMs * 2.5, Math.min(usual * 3, LONGEST)), line: Cut = [], gaps: Cut = [];
  data.forEach((p, i) => {
    const before = data[i - 1];
    if (before && p[0] - before[0] > limit) {
      line.push([before[0] + 1, null]);
      if (gaps.at(-2)?.[0] === before[0]) gaps.pop(); else gaps.push(before);
      gaps.push(p, [p[0] + 1, null]);
    }
    line.push(p);
  });
  return { line, gaps };
}
export const hasGaps = (l: { data: Dot[]; bucketSec?: number }) => !!l.bucketSec && splitGaps(l.data, l.bucketSec * 1000).gaps.length > 0;
/** Ogni quanto c'è un punto, per dire a che tempo si riferiscono le visite. */
export const everyLabel = (sec: number) => ({ 600: "10 minutes", 3600: "hour", 14_400: "4 hours", 86_400: "day", 604_800: "week" })[sec] ?? `${Math.round(sec / 3600)} hours`;
