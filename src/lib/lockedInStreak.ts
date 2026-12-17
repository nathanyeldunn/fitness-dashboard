import { addDaysISO, weekdayOfISO } from "./dateUtils";

export const MILESTONES = [3, 7, 14, 21, 28];

/** What each daily item is worth. Tweak here to make the streak stricter or looser. */
export const WEIGHTS = { Training: 30, Protein: 30, Water: 20, Sleep: 8, Calories: 7, Supplements: 5 };
export type Item = keyof typeof WEIGHTS;
/** Share of the weight a day needs, out of 100. */
export const PASS_SCORE = 75;

export interface DayResult {
  /** What missed that day; empty when everything was met. */
  failed: Item[];
  passed: boolean;
}

/** Scores a day over the items being tracked; something never logged is left out rather than counted against. */
export function judgeDay(tracked: Item[], failed: Item[]): DayResult {
  const total = tracked.reduce((t, i) => t + WEIGHTS[i], 0);
  const lost = failed.reduce((t, i) => t + WEIGHTS[i], 0);
  return { failed, passed: total === 0 || ((total - lost) / total) * 100 >= PASS_SCORE };
}

/** Blue for the first week, fire up to a month, gold beyond. */
export function streakTier(days: number): "blue" | "fire" | "gold" {
  return days > 30 ? "gold" : days >= 7 ? "fire" : "blue";
}

export type DayStatus = "locked" | "grace" | "broken" | "today";

export interface LockedDay {
  date: string;
  /** What missed that day; empty when everything was met. */
  failed: string[];
  status: DayStatus;
}

export interface LockedStreak {
  current: number;
  best: number;
  /** Oldest first. */
  days: LockedDay[];
}

/**
 * Walks from `first` to `today`. Each Sunday-start week forgives one failed
 * day (it neither adds nor resets); a second resets. A failed weekly check,
 * judged once the week is over, uses that week's grace day or resets. Today
 * counts once it passes and never breaks the streak before it ends.
 */
export function lockedInStreak(
  first: string | null,
  today: string,
  judge: (date: string) => DayResult,
  weeklyFailed: (weekStart: string) => string[],
): LockedStreak {
  const days: LockedDay[] = [];
  let current = 0;
  let best = 0;
  let graceUsed = false;
  for (let date = first; date !== null && date <= today; date = addDaysISO(date, 1)) {
    const weekday = weekdayOfISO(date);
    if (weekday === 0) graceUsed = false;
    const result = judge(date);
    const failed: string[] = [...result.failed];
    let status: DayStatus;
    if (result.passed) {
      status = "locked";
      current += 1;
    } else if (date === today) {
      status = "today";
    } else if (!graceUsed) {
      status = "grace";
      graceUsed = true;
    } else {
      status = "broken";
      current = 0;
    }
    best = Math.max(best, current);

    if (weekday === 6 && date < today) {
      const missed = weeklyFailed(addDaysISO(date, -6));
      if (missed.length > 0) {
        if (graceUsed) {
          current = 0;
          status = "broken";
        } else {
          graceUsed = true;
          if (status === "locked") status = "grace";
        }
        failed.push(...missed);
      }
    }
    days.push({ date, failed, status });
  }
  return { current, best, days };
}
