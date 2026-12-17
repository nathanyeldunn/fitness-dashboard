import { loadBody } from "../body/bodyData";
import { addDaysISO } from "../lib/dateUtils";
import { mean } from "../lib/recoveryDay";
import { getCompletedTrainingDaysInRange } from "../lib/db/calendar";
import { getCalendarCells } from "../lib/db/calendarCells";
import { getGoalSettings } from "../lib/db/goals";
import { weekStartOf } from "../lib/db/weekTraining";
import { getWeekTargets } from "../lib/db/weekTargets";
import { getWeeklyVolume } from "../lib/db/weeklyVolume";
import { getWorkoutHistory } from "../lib/db/workoutHistory";
import { trainingWeekStreak } from "../lib/streaks";
import { weekGoal, weekMinimum } from "../lib/weekAdherence";

const WEEKS_BACK = 52;

/** Numbers for the Training tab's "This week" card: the Sunday-to-Saturday week containing `today`. */
export async function loadTrainingSummary(today: string) {
  const start = weekStartOf(today);
  const end = addDaysISO(start, 6);
  const elapsed = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i)).filter((d) => d <= today);
  const [calendarWeeks, trend, cells, history, goals, targets] = await Promise.all([
    getWeeklyVolume(end),
    getWeeklyVolume(today),
    getCalendarCells(elapsed),
    getWorkoutHistory(),
    getGoalSettings(),
    getWeekTargets(today),
  ]);
  const body = await loadBody(today);
  const thisWeek = start;
  const weeks = Array.from({ length: WEEKS_BACK + 1 }, (_, i) => addDaysISO(thisWeek, -7 * i));
  const counts = await Promise.all(weeks.map((w) => getCompletedTrainingDaysInRange(w, addDaysISO(w, 6))));
  const countByWeek = new Map(weeks.map((w, i) => [w, counts[i]]));
  const goalOf = (w: string) => weekGoal(targets, w, goals.workoutsPerWeekGoal);

  const days = [...cells.values()];
  const durations = history.filter((h) => h.date >= start && h.date <= today).flatMap((h) => (h.durationMs === null ? [] : [h.durationMs]));
  return {
    start,
    end,
    recovery: mean(body.recovery.days.filter((d) => d.date >= start).map((d) => d.score)),
    tonnage: calendarWeeks[0].tonnage,
    lastTonnage: calendarWeeks[1].tonnage,
    /** Rolling 7-day windows, oldest first, so the line doesn't dip early in a week. */
    tonnageByWeek: trend.map((w) => w.tonnage).reverse(),
    rest: days.filter((c) => c.isRest && !c.completed).length,
    avgDurationMs: durations.length > 0 ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    week: { done: countByWeek.get(thisWeek) ?? 0, target: goalOf(thisWeek) },
    streak: trainingWeekStreak(countByWeek, (w) => weekMinimum(goalOf(w)), thisWeek),
  };
}
