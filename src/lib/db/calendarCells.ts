import { db } from "./database";
import { getCalendarDaysInRange, getCalendarSettings, getManualRestDays } from "./calendar";
import { getCustomWorkoutsInRange } from "./customWorkouts";
import { getOneRepMaxTestOutcomes, type OneRepMaxTestOutcome } from "./trainingMaxes";
import { weekdayOfISO } from "../dateUtils";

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
