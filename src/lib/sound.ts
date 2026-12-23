/**
 * Suoni sintetizzati con la Web Audio API, senza file audio. Il timbro è quello di una tastiera di legno:
 * attacco morbido, poche armoniche, una coda di ambiente corta. Nessun suono parte da solo mentre si legge,
 * tranne il boom di un gioco, gli avvisi sui preferiti e, nella pagina di un gioco, il cambio dei suoi giocatori.
 * Il contesto nasce al primo gesto dell'utente, come richiedono i browser.
 */
export type SoundName = "click" | "step" | "select" | "open" | "star" | "tick" | "alert" | "breakout";
const KEY = "undertick:sound-2";
const DEFAULT = { muted: false, volume: 0.3 };
const MIN_GAP: Record<SoundName, number> = { click: 50, step: 40, select: 80, open: 120, star: 120, tick: 4000, alert: 2500, breakout: 3000 };

/** Note di una pentatonica di Re: qualsiasi successione resta consonante. */
const NOTE = { D4: 293.66, "F#4": 369.99, A4: 440, B4: 493.88, D5: 587.33, "F#5": 739.99, A5: 880 };
interface Hit { at: number; freq: number; gain: number; decay: number; bright?: number }
const SOUNDS: Record<SoundName, Hit[]> = {
  click: [{ at: 0, freq: NOTE.D4, gain: 0.3, decay: 0.07, bright: 0.25 }],
  select: [{ at: 0, freq: NOTE.A4, gain: 0.32, decay: 0.22 }, { at: 0.07, freq: NOTE.D5, gain: 0.26, decay: 0.32 }],
  step: [{ at: 0, freq: NOTE.D4, gain: 0.26, decay: 0.11, bright: 0.2 }],
  open: [{ at: 0, freq: NOTE.D4, gain: 0.2, decay: 0.16 }, { at: 0.045, freq: NOTE.A4, gain: 0.17, decay: 0.24 }],
  star: [{ at: 0, freq: NOTE["F#4"], gain: 0.24, decay: 0.16 }, { at: 0.06, freq: NOTE.A4, gain: 0.24, decay: 0.2 }, { at: 0.12, freq: NOTE["F#5"], gain: 0.22, decay: 0.5 }],
  alert: [{ at: 0, freq: NOTE.B4, gain: 0.3, decay: 0.3 }, { at: 0.13, freq: NOTE["F#5"], gain: 0.28, decay: 0.55 }],
  tick: [{ at: 0, freq: NOTE.D5, gain: 0.09, decay: 0.12 }],
  breakout: [{ at: 0, freq: NOTE.D5, gain: 0.3, decay: 0.45 }, { at: 0.11, freq: NOTE["F#5"], gain: 0.28, decay: 0.5 }, { at: 0.22, freq: NOTE.A5, gain: 0.3, decay: 0.9 }],
};

/** Catena comune: filtro che toglie l'asprezza, più un riverbero di mezzo secondo generato da rumore. */
export function buildBus(ctx: BaseAudioContext): { input: GainNode; output: GainNode } {
  const input = ctx.createGain(), output = ctx.createGain(), tone = ctx.createBiquadFilter(), room = ctx.createConvolver(), wet = ctx.createGain(), limiter = ctx.createDynamicsCompressor();
  tone.type = "lowpass"; tone.frequency.value = 3200; tone.Q.value = 0.4;
  const n = Math.ceil(ctx.sampleRate * 0.55), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * 0.25; d[i] = low * (1 - i / n) ** 3.2; } // rumore scurito, coda che si spegne
  }
  room.buffer = ir; wet.gain.value = 0.22;
  input.connect(tone); tone.connect(limiter); tone.connect(room); room.connect(wet).connect(limiter); limiter.connect(output);
  return { input, output };
}

/** Gradi della pentatonica: nelle scelte in fila (24h, 7d, 30d…) ogni passo sale di una nota. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
/** Fruscio breve e filtrato: accompagna ciò che si apre. */
function whoosh(ctx: BaseAudioContext, out: AudioNode, t: number) {
  const len = 0.2, buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), band = ctx.createBiquadFilter(), g = ctx.createGain();
  src.buffer = buf; band.type = "bandpass"; band.Q.value = 0.9;
  band.frequency.setValueAtTime(350, t); band.frequency.exponentialRampToValueAtTime(1500, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(band).connect(g).connect(out); src.start(t);
  src.onended = () => { src.disconnect(); band.disconnect(); g.disconnect(); };
}

export function schedule(ctx: BaseAudioContext, out: AudioNode, name: SoundName, t0: number, step = 0) {
  if (name === "open") whoosh(ctx, out, t0);
  const up = 2 ** (SCALE[Math.min(Math.max(step, 0), SCALE.length - 1)]! / 12);
  for (const h of SOUNDS[name]) {
    const t = t0 + h.at;
    // Fondamentale più la quarta armonica, che si spegne subito: è ciò che fa suonare "di legno" una barra percossa.
    for (const [ratio, level, len] of [[1, 1, 1], [3.93, h.bright ?? 0.16, 0.22]] as const) {
      const osc = ctx.createOscillator(), g = ctx.createGain(), end = t + 0.006 + h.decay * len;
      osc.frequency.value = h.freq * up * ratio;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(h.gain * level, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(g).connect(out);
      osc.start(t); osc.stop(end + 0.02);
      osc.onended = () => { osc.disconnect(); g.disconnect(); };
    }
  }
}

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private bus: ReturnType<typeof buildBus> | null = null;
  private last: Partial<Record<SoundName, number>> = {};
  private listeners = new Set<() => void>();
  private state = DEFAULT;

  /** Da chiamare una volta nel browser: legge le preferenze e si arma sul primo gesto. */
  init(): () => void {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as { muted?: unknown; volume?: unknown } | null;
      if (s) this.state = { muted: s.muted === true, volume: typeof s.volume === "number" ? Math.min(1, Math.max(0, s.volume)) : DEFAULT.volume };
    } catch { /* preferenze illeggibili: restano quelle di base */ }
    this.emit();
    const unlock = () => this.unlock();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => { window.removeEventListener("pointerdown", unlock); window.removeEventListener("keydown", unlock); };
  }
  subscribe = (cb: () => void) => { this.listeners.add(cb); return () => void this.listeners.delete(cb); };
  snapshot = () => this.state;
  setMuted(muted: boolean) { this.update({ volume: this.state.volume || DEFAULT.volume, muted }); }
  setVolume(volume: number) { this.update({ volume, muted: volume === 0 }); }

  play(name: SoundName, step = 0) {
    const { ctx, bus } = this;
    if (!ctx || !bus || ctx.state !== "running" || this.state.muted || document.hidden) return;
    const now = performance.now();
    if (now - (this.last[name] ?? -Infinity) < MIN_GAP[name]) return;
    this.last[name] = now;
    schedule(ctx, bus.input, name, ctx.currentTime + 0.005, step);
  }

  private unlock() {
    if (!this.ctx) {
      if (typeof AudioContext === "undefined") return;
      this.ctx = new AudioContext({ latencyHint: "interactive" });
      this.bus = buildBus(this.ctx);
      this.bus.output.gain.value = this.level();
      this.bus.output.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }
  private level() { return this.state.muted ? 0 : this.state.volume ** 1.6; } // curva percettiva
  private update(next: { muted: boolean; volume: number }) {
    this.state = next;
    if (this.bus && this.ctx) this.bus.output.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.015);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* navigazione privata */ }
    this.emit();
  }
  private emit() { for (const l of this.listeners) l(); }
}
export const sound = new SoundEngine();
