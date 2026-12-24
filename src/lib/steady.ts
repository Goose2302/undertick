/** Un valore e il periodo in cui Roblox lo ha mostrato: prima e ultima lettura, in millisecondi. */
export type Stretch = [from: number, to: number, playing: number];

/**
 * Roblox risponde da copie non allineate: per un minuto o due dopo ogni aggiornamento le risposte saltano
 * tra il numero nuovo e quello di prima. Disegnate così come arrivano farebbero un dente di sega che non esiste.
 * Un numero già superato da poco si ignora, a meno che quello nuovo non sia sparito dalle risposte: allora è tornato davvero.
 */
const RECENT = 4 * 60_000, ABSENT = 60_000;

export class Steady {
  readonly list: Stretch[] = [];
  private last = 0;
  constructor(private keep = 20 * 60_000) {}

  /** Aggiunge una lettura. Restituisce true quando il numero è cambiato. */
  push(at: number, playing: number): boolean {
    if (at <= this.last) return false;
    const gap = this.last ? at - this.last : 0, cur = this.list.at(-1);
    this.last = at;
    if (cur?.[2] === playing) { cur[1] = at; return false; }
    if (cur && at - cur[1] < Math.max(ABSENT, gap * 2.5) && this.list.slice(0, -1).some((s) => s[2] === playing && at - s[1] < RECENT)) return false;
    this.list.push([at, at, playing]);
    while (this.list.length > 1 && this.list[1]![0] < at - this.keep) this.list.shift(); // resta sempre un punto prima della finestra
    return true;
  }
  get readAt() { return this.last; }
}
