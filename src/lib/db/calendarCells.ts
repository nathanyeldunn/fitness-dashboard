import { db } from "./database";
import { getCalendarDaysInRange, getCalendarSettings, getManualRestDays } from "./calendar";
import { getCustomWorkoutsInRange } from "./customWorkouts";
import { getOneRepMaxTestOutcomes, type OneRepMaxTestOutcome } from "./trainingMaxes";
import { todayISO, weekdayOfISO } from "../dateUtils";
import { judgeWeek, type DayMark, type WeekSummary } from "../weekAdherence";
import { getWeekTargets } from "./weekTargets";

export interface CalendarCell {
  date: string;
  /** Any logged workout that day (in progress or completed): the Calendar's dumbbell badge. */
  hasLogged: boolean;
  /** Finished workout: the Calendar's blue fill. */
  completed: boolean;
  /** Rest day with nothing logged: the Calendar's moon badge. */
  isRest: boolean;
  /** 1RM test result for the day; undefined when it isn't a test day. */
  outcome?: OneRepMaxTestOutcome;
  /** Past day without a workout in a tracked week: a spare ("flex") or a missed session. */
  mark?: DayMark;
}

/**
 * Per-date state for a range, using the same rules as the Calendar page grid so a Home calendar tile always
 * matches it: only completed plan days (and any custom workout) count as logged, and a day is rest when
 * nothing is logged and it is a manual rest day or on a default rest weekday.
 */
export async function getCalendarCells(dates: string[]): Promise<Map<string, CalendarCell>> {
  const start = dates[0];
  const end = dates[dates.length - 1];
  const [calDays, rests, customs, settings] = await Promise.all([
    getCalendarDaysInRange(start, end).then((rows) => rows.filter((c) => c.status === "completed")),
    getManualRestDays(start, end),
    getCustomWorkoutsInRange(start, end),
    getCalendarSettings(),
  ]);
  const dayIds = [...new Set(calDays.map((c) => c.dayId))];
  const days = dayIds.length > 0 ? await db.days.bulkGet(dayIds) : [];
  const dayExists = new Set(days.filter((d): d is NonNullable<typeof d> => !!d).map((d) => d.id));
  const outcomes = await getOneRepMaxTestOutcomes(dayIds, customs.map((w) => w.id));

  const planByDate = new Map(calDays.filter((c) => dayExists.has(c.dayId)).map((c) => [c.scheduledDate, c]));
  const customByDate = new Map(customs.map((w) => [w.date, w]));
  const restDates = new Set(rests.map((r) => r.date));

  const cells = new Map<string, CalendarCell>();
  for (const date of dates) {
    const plan = planByDate.get(date);
    const custom = customByDate.get(date);
    const hasLogged = Boolean(plan) || Boolean(custom);
    const outcome = custom ? outcomes.byCustomWorkoutId.get(custom.id) : plan ? outcomes.byDayId.get(plan.dayId) : undefined;
    cells.set(date, {
      date,
      hasLogged,
      completed: Boolean(plan) || custom?.status === "completed",
      isRest: !hasLogged && (restDates.has(date) || settings.defaultRestWeekdays.includes(weekdayOfISO(date))),
      outcome,
    });
  }
  return cells;
}

/**
 * Calendar cells plus the weekly verdicts, keyed by each week's Sunday. `dates`
 * must be whole Sunday-first weeks. Weeks with no stored target (before
 * tracking began, or still to come) get no marks and no summary.
 */
export async function getCalendarWeeks(dates: string[]): Promise<{ cells: Map<string, CalendarCell>; weeks: Map<string, WeekSummary> }> {
  const today = todayISO();
  const [cells, targets, settings, rests] = await Promise.all([
    getCalendarCells(dates),
    getWeekTargets(today),
    getCalendarSettings(),
    getManualRestDays(dates[0], dates[dates.length - 1]),
  ]);
  const all = [...cells.values()];
  const trained = new Set(all.filter((c) => c.completed).map((c) => c.date));
  const inProgress = new Set(all.filter((c) => c.hasLogged && !c.completed).map((c) => c.date));
  const restDates = new Set(rests.map((r) => r.date));
  // Sunday is the off day unless the user has chosen their own.
  const restWeekdays = settings.defaultRestWeekdays.length > 0 ? settings.defaultRestWeekdays : [0];

  const weeks = new Map<string, WeekSummary>();
  for (let i = 0; i < dates.length; i += 7) {
    const start = dates[i];
    const target = targets[start];
    if (!target || start > today) continue;
    const { marks, summary } = judgeWeek({ start, target, today, trained, inProgress, restWeekdays, restDates });
    for (const [date, mark] of marks) cells.set(date, { ...cells.get(date)!, mark });
    weeks.set(start, summary);
  }
  return { cells, weeks };
}
