/**
 * Decide ogni quanto ricampionare un gioco.
 *
 * games.roblox.com/v1/games accetta 50 id a richiesta. Con una richiesta ogni 6,5 s si leggono circa
 * 460 giochi al minuto: con 45.000 giochi in catalogo le fasce qui sotto ne chiedono circa 500. I giochi grandi hanno la precedenza,
 * quindi a restare indietro sono solo i più piccoli.
 */
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

export function nextPollDelay(playing: number, zeroStreak: number, pinned = false): number {
  let ms: number;
  if (playing >= 10_000) ms = 5 * MIN;
  else if (playing >= 1_000) ms = 15 * MIN;
  else if (playing >= 100) ms = HOUR;
  else if (playing >= 1) ms = 6 * HOUR;
  // Ogni zero consecutivo raddoppia l'attesa: 1, 2, 4… fino a 30 giorni.
  else ms = Math.min(DAY * 2 ** Math.max(0, zeroStreak - 1), 30 * DAY);
  return pinned ? Math.min(ms, 15 * MIN) : ms;
}

/** Sparpaglia le scadenze di ±10% per non creare picchi di richieste. */
export const withJitter = (ms: number, rnd = Math.random()) => Math.round(ms * (0.9 + rnd * 0.2));

export const BREAKOUT = { ratio: 1.5, minGain: 200, minHours: 12, cooldownMs: 6 * HOUR };
export function isBreakout(playing: number, avg24: number | null, cov24: number): boolean {
  return avg24 !== null && cov24 >= BREAKOUT.minHours && avg24 > 0
    && playing >= avg24 * BREAKOUT.ratio && playing - avg24 >= BREAKOUT.minGain;
}
