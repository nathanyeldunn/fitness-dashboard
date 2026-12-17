/** The 0-100 gauge for a DOTS score, and how often each muscle has been trained. Pure; no DB access. */
import type { MuscleTag, Subgroup } from "./muscles";

/** [DOTS, gauge] pairs at each band edge; values in between are interpolated. */
const POINTS: [number, number][] = [[0, 0], [200, 40], [250, 55], [300, 70], [350, 80], [400, 90], [500, 100]];
const LABELS = ["Newer", "Intermediate", "Strong", "Advanced", "Very strong", "National", "World-class"];

export function gaugeScore(dots: number): number {
  for (let i = 1; i < POINTS.length; i++) {
    const [d0, g0] = POINTS[i - 1];
    const [d1, g1] = POINTS[i];
    if (dots < d1) return Math.round(g0 + ((Math.max(d0, dots) - d0) / (d1 - d0)) * (g1 - g0));
  }
  return 100;
}

export function gaugeLabel(dots: number): string {
  let i = 0;
  POINTS.forEach(([d], n) => {
    if (dots >= d) i = n;
  });
  return LABELS[i];
}

export const SESSION_WEEKS = 4;
export type TrainedLevel = "heavy" | "moderate" | "light";

/** Average sessions a week over the last 4 weeks: 2+ heavy, 1 to 2 moderate, under 1 light. */
export function trainedLevel(perWeek: number): TrainedLevel {
  return perWeek >= 2 ? "heavy" : perWeek >= 1 ? "moderate" : "light";
}

/** Days each muscle was trained (as primary or secondary) from `since` on, as a weekly average. */
export function sessionsPerWeek(exercises: { tag: MuscleTag | null; dates: string[] }[], since: string): Map<Subgroup, number> {
  const days = new Map<Subgroup, Set<string>>();
  for (const e of exercises) {
    for (const sub of e.tag ? [e.tag.primary, e.tag.secondary] : []) {
      if (!sub) continue;
      const set = days.get(sub) ?? new Set<string>();
      for (const d of e.dates) if (d >= since) set.add(d);
      days.set(sub, set);
    }
  }
  return new Map([...days].map(([sub, set]) => [sub, set.size / SESSION_WEEKS]));
}
