import type { SleepInput } from "./types";

/** Duration score: 100 inside the target window, falling linearly to 0 at 4 h (short side) and 12 h (long side). */
export function durationScore(hours: number, targetMinH = 7.5, targetMaxH = 9): number {
  if (hours >= targetMinH && hours <= targetMaxH) return 100;
  if (hours < targetMinH) return Math.max(0, 100 - (targetMinH - hours) * (100 / (targetMinH - 4)));
  return Math.max(0, 100 - (hours - targetMaxH) * (100 / (12 - targetMaxH)));
}

/** 70% duration + 30% rested feeling (rested * 10); duration alone when rested is blank. */
export function sleepScore(s: SleepInput): { score: number; flags: string[] } {
  const d = durationScore(s.durationMin / 60, s.targetMinH, s.targetMaxH);
  if (s.rested === null) return { score: d, flags: ["No rested rating"] };
  return { score: 0.7 * d + 0.3 * (s.rested * 10), flags: [] };
}
