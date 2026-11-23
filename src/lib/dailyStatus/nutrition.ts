import type { NutritionInput } from "./types";

export const FINAL_HOUR = 21;
const PACE_START = 7;
const PACE_SPAN = 14;
const PACE_FLOOR = 0.3;

export interface NutritionScore {
  score: number | null;
  provisional: boolean;
  flags: string[];
}

/** Share of the day that "should" be eaten by this hour: 0 at 07:00 rising linearly to 1 at 21:00. */
export function paceFraction(hourDecimal: number): number {
  return Math.min(1, Math.max(0, (hourDecimal - PACE_START) / PACE_SPAN));
}

/**
 * Past days: protein / goal, capped at 100; no entries = missing (cannot tell fasting from not logging).
 * Today before 21:00: provisional, scored against a pace target (floor 30% of goal) so a 9 AM check isn't punished; never triggers the cap.
 * Today from 21:00: the full-goal rule.
 */
export function nutritionScore(n: NutritionInput): NutritionScore {
  const goal = n.proteinGoal;
  if (!(goal > 0)) return { score: null, provisional: false, flags: [] };
  const provisional = n.isToday && n.hourDecimal < FINAL_HOUR;
  if (n.protein === null) {
    if (provisional) return { score: 0, provisional: true, flags: ["Nothing logged yet"] };
    return { score: null, provisional: false, flags: [] };
  }
  if (provisional) {
    const target = goal * Math.max(paceFraction(n.hourDecimal), PACE_FLOOR);
    return { score: Math.min(100, (n.protein / target) * 100), provisional: true, flags: [] };
  }
  return { score: Math.min(100, (n.protein / goal) * 100), provisional: false, flags: [] };
}
