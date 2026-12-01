import { addDaysISO, weekdayOfISO } from "./dateUtils";

/** The user's weekly minimum (project brief: minimum 4, goal 5-6). */
export const MIN_SESSIONS = 4;

/** A week's planned sessions: its stored plan-week target, else the fixed weekly goal (no plan, or before tracking). */
export function weekGoal(targets: Record<string, number>, weekStart: string, fixedGoal: number): number {
  return Math.max(targets[weekStart] ?? fixedGoal, 1);
}

/** Sessions that keep a week alive: the minimum, or the whole plan week when that is smaller. */
export function weekMinimum(target: number): number {
  return Math.min(MIN_SESSIONS, target);
}

export type DayMark = "missed" | "flex";
/** "short": the plan week can't be completed but the minimum can. "under": the minimum is out of reach too. */
export type ShortfallLevel = "short" | "under";

export interface WeekSummary {
  done: number;
  target: number;
  level: ShortfallLevel | null;
}

export interface WeekInput {
  /** Sunday that starts the week. */
  start: string;
  /** Training days in the plan week that was current. */
  target: number;
  today: string;
  /** Dates with a finished workout. */
  trained: Set<string>;
  /** Dates with a workout started but not finished: never marked missed. */
  inProgress: Set<string>;
  /** Weekdays (0 = Sunday) that are always off. */
  restWeekdays: number[];
  /** Single dates marked as rest by hand. */
  restDates: Set<string>;
}

/**
 * Judges one week. The days left over after the target are spare: past days
 * without a workout use them up first ("flex"), and any after that are
 * "missed". A hand-marked rest day uses a spare and is never "missed".
 */
export function judgeWeek(w: WeekInput): { marks: Map<string, DayMark>; summary: WeekSummary } {
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(w.start, i));
  const isOff = (d: string) => w.restWeekdays.includes(weekdayOfISO(d));
  const done = dates.filter((d) => w.trained.has(d)).length;
  const usable = dates.filter((d) => !isOff(d)).length;
  const handRest = dates.filter((d) => !isOff(d) && !w.trained.has(d) && w.restDates.has(d)).length;
  // A session on an always-off day is one fewer needed from the other days.
  const extra = dates.filter((d) => isOff(d) && w.trained.has(d)).length;
  let spare = usable + extra - w.target - handRest;

  const marks = new Map<string, DayMark>();
  for (const d of dates) {
    if (d >= w.today || isOff(d) || w.trained.has(d) || w.inProgress.has(d) || w.restDates.has(d)) continue;
    if (spare > 0) {
      spare -= 1;
      marks.set(d, "flex");
    } else if (done < w.target) {
      marks.set(d, "missed");
    }
  }

  const remaining = dates.filter((d) => d >= w.today && !isOff(d) && !w.trained.has(d) && !w.restDates.has(d)).length;
  const best = Math.min(w.target, done + remaining);
  const level = best >= w.target ? null : best >= weekMinimum(w.target) ? "short" : "under";
  return { marks, summary: { done, target: w.target, level } };
}
