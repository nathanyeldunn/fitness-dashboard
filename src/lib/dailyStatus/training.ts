import type { TrainingInput } from "./types";

export const MIN_SESSIONS = 4;

/** Sessions score: goal or more is 100; the 4/week minimum is worth 80; below it scales down linearly. */
export function sessionsScore(done: number, goal: number): number {
  if (goal <= MIN_SESSIONS) return done >= goal ? 100 : goal > 0 ? (80 * done) / goal : 100;
  if (done >= goal) return 100;
  if (done >= MIN_SESSIONS) return 80 + (20 * (done - MIN_SESSIONS)) / (goal - MIN_SESSIONS);
  return (80 * done) / MIN_SESSIONS;
}

/** Volume vs the mean of the prior windows. Null when fewer than 2 prior windows had any sets. */
export function volumeScore(last7: number, prior: number[]): { score: number; flags: string[] } | null {
  if (prior.filter((p) => p > 0).length < 2) return null;
  const mean = prior.reduce((a, b) => a + b, 0) / prior.length;
  if (mean <= 0) return null;
  const r = last7 / mean;
  if (r > 1.5) return { score: 85, flags: ["Volume spike"] };
  if (r >= 0.9) return { score: 100, flags: [] };
  if (r >= 0.4) return { score: (100 * (r - 0.4)) / 0.5, flags: [] };
  return { score: 0, flags: [] };
}

export function trainingScore(t: TrainingInput): { score: number | null; flags: string[] } {
  if (!t.anyWorkoutEver) return { score: null, flags: [] };
  const s = sessionsScore(t.done, t.goal);
  const v = volumeScore(t.hardSetsLast7, t.priorHardSets);
  if (!v) return { score: s, flags: [] };
  return { score: 0.6 * s + 0.4 * v.score, flags: v.flags };
}
