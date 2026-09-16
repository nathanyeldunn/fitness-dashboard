import { db } from "./database";
import { addDaysISO, weekdayOfISO } from "../dateUtils";
import { getCustomWorkoutsInRange } from "./customWorkouts";
import type {
  CalendarDayRecord,
  CalendarSettingsRecord,
  ManualRestDayRecord,
  PlanScheduleRecord,
} from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

interface PlacementDay {
  id: string;
  kind: "training" | "rest";
}

interface Placement {
  dayId: string;
  scheduledDate: string;
}

/** Days land on consecutive dates in the plan's own order — rest days wherever the spreadsheet put them. */
function naturalPlacement(weeksOfDays: PlacementDay[][], startDate: string): Placement[] {
  const result: Placement[] = [];
  let idx = 0;
  for (const days of weeksOfDays) {
    for (const d of days) {
      result.push({ dayId: d.id, scheduledDate: addDaysISO(startDate, idx) });
      idx += 1;
    }
  }
  return result;
}

/**
 * Each week's rest days are pinned to the preferred weekdays, taken in
 * priority order (restWeekdays[0] first) up to however many rest days that
 * particular week actually has; training days keep their original relative
 * order and fill the remaining dates contiguously. Priority order matters
 * because not every week has the same rest-day count — e.g. a 5-day training
 * week has 2 rest days, a 6-day training week has only 1. With restWeekdays
 * = [Sunday, Saturday], Sunday is the rest day every week; Saturday only
 * joins it on weeks that have a second rest day to place. This keeps the
 * result deterministic instead of picking whichever preferred weekday
 * happens to fall first in that week's date window.
 */
function weekdayPinnedPlacement(weeksOfDays: PlacementDay[][], startDate: string, restWeekdays: number[]): Placement[] {
  const result: Placement[] = [];
  let cursor = startDate;

  for (const days of weeksOfDays) {
    const windowDates = days.map((_, i) => addDaysISO(cursor, i));
    const trainingQueue = days.filter((d) => d.kind === "training");
    const restQueue = days.filter((d) => d.kind === "rest");
    const restCount = restQueue.length;

    const dateByWeekday = new Map<number, string>();
    for (const date of windowDates) dateByWeekday.set(weekdayOfISO(date), date);

    const restDates = new Set<string>();
    for (const weekday of restWeekdays) {
      if (restDates.size >= restCount) break;
      const date = dateByWeekday.get(weekday);
      if (date) restDates.add(date);
    }
    // If the preference list doesn't cover this week's rest count, fill the
    // remainder from the end of the window so training stays contiguous from
    // the start.
    for (let i = windowDates.length - 1; i >= 0 && restDates.size < restCount; i--) {
      restDates.add(windowDates[i]);
    }

    let ti = 0;
    let ri = 0;
    for (const date of windowDates) {
      if (restDates.has(date)) {
        result.push({ dayId: restQueue[ri].id, scheduledDate: date });
        ri += 1;
      } else {
        result.push({ dayId: trainingQueue[ti].id, scheduledDate: date });
        ti += 1;
      }
    }
    cursor = addDaysISO(cursor, days.length);
  }

  return result;
}

async function getDaysByWeek(planId: string): Promise<PlacementDay[][]> {
  const weeks = await db.weeks.where("planId").equals(planId).sortBy("order");
  const allDays = await db.days.where("planId").equals(planId).sortBy("order");
  return weeks.map((w) => allDays.filter((d) => d.weekId === w.id).map((d) => ({ id: d.id, kind: d.kind })));
}

function computePlacement(daysByWeek: PlacementDay[][], startDate: string, restWeekdays: number[]): Placement[] {
  return restWeekdays.length > 0
    ? weekdayPinnedPlacement(daysByWeek, startDate, restWeekdays)
    : naturalPlacement(daysByWeek, startDate);
}

const SETTINGS_ID = "singleton";

export async function getCalendarSettings(): Promise<CalendarSettingsRecord> {
  const existing = await db.calendarSettings.get(SETTINGS_ID);
  return existing ?? { id: SETTINGS_ID, defaultRestWeekdays: [] };
}

export async function setDefaultRestWeekdays(weekdays: number[]): Promise<void> {
  await db.calendarSettings.put({ id: SETTINGS_ID, defaultRestWeekdays: weekdays });
}

export async function getPlanSchedules(): Promise<PlanScheduleRecord[]> {
  return db.planSchedules.orderBy("order").toArray();
}

/**
 * A plan's placed date range spans from its start date for exactly as many
 * days as it has total (training + rest) — that span doesn't change when
 * rest days get repositioned within it, only which date within it is rest.
 */
export async function computeScheduleEndDate(planId: string, startDate: string): Promise<string> {
  const daysByWeek = await getDaysByWeek(planId);
  const totalDays = daysByWeek.reduce((sum, days) => sum + days.length, 0);
  return addDaysISO(startDate, Math.max(totalDays - 1, 0));
}

export interface ScheduleOverlap {
  schedule: PlanScheduleRecord;
  rangeStart: string;
  rangeEnd: string;
}

/**
 * Existing schedules (optionally excluding one, e.g. the one being edited)
 * whose actual placed date range — read from their real calendarDays, so a
 * prior shift is accounted for — intersects [candidateStart, candidateEnd].
 */
export async function findOverlappingSchedules(
  candidateStart: string,
  candidateEnd: string,
  excludeScheduleId?: string,
): Promise<ScheduleOverlap[]> {
  const schedules = await getPlanSchedules();
  const overlaps: ScheduleOverlap[] = [];
  for (const schedule of schedules) {
    if (schedule.id === excludeScheduleId) continue;
    const rows = await db.calendarDays.where("planScheduleId").equals(schedule.id).toArray();
    if (rows.length === 0) continue;
    let rangeStart = rows[0].scheduledDate;
    let rangeEnd = rows[0].scheduledDate;
    for (const r of rows) {
      if (r.scheduledDate < rangeStart) rangeStart = r.scheduledDate;
      if (r.scheduledDate > rangeEnd) rangeEnd = r.scheduledDate;
    }
    if (candidateStart <= rangeEnd && candidateEnd >= rangeStart) {
      overlaps.push({ schedule, rangeStart, rangeEnd });
    }
  }
  return overlaps;
}

/**
 * Removes a plan from the calendar — e.g. the plan was aborted partway
 * through and a new one is starting instead. Deletes the schedule and its
 * calendar-date placements only; the imported plan/weeks/days/exercises and
 * any logged performed sets or training maxes are untouched, so the plan can
 * be rescheduled fresh later without losing history.
 */
export async function unschedulePlan(planScheduleId: string): Promise<void> {
  const calDays = await db.calendarDays.where("planScheduleId").equals(planScheduleId).toArray();
  await db.transaction("rw", db.planSchedules, db.calendarDays, async () => {
    await db.calendarDays.bulkDelete(calDays.map((c) => c.id));
    await db.planSchedules.delete(planScheduleId);
  });
}

/** Places a plan on the calendar starting at startDate. Empty restWeekdays = plan's own spreadsheet order. */
export async function schedulePlan(planId: string, startDate: string, restWeekdays: number[] = []): Promise<string> {
  const daysByWeek = await getDaysByWeek(planId);
  const existing = await getPlanSchedules();

  const scheduleId = makeId("psched");
  const schedule: PlanScheduleRecord = {
    id: scheduleId,
    planId,
    startDate,
    order: existing.length,
    restWeekdays,
  };

  const placement = computePlacement(daysByWeek, startDate, restWeekdays);
  const calendarDays: CalendarDayRecord[] = placement.map((p) => ({
    id: makeId("cald"),
    planScheduleId: scheduleId,
    dayId: p.dayId,
    scheduledDate: p.scheduledDate,
    status: "scheduled",
    manuallyMoved: false,
  }));

  await db.transaction("rw", db.planSchedules, db.calendarDays, async () => {
    await db.planSchedules.add(schedule);
    await db.calendarDays.bulkAdd(calendarDays);
  });

  return scheduleId;
}

/**
 * Recomputes this schedule's dates against a new rest-weekday preference.
 * Completed days never move, and neither do days you've individually moved
 * by hand (see moveCalendarDay) — a rest-day recompute shouldn't silently
 * undo a deliberate one-off placement.
 */
export async function updateScheduleRestWeekdays(planScheduleId: string, restWeekdays: number[]): Promise<void> {
  const schedule = await db.planSchedules.get(planScheduleId);
  if (!schedule) return;

  const daysByWeek = await getDaysByWeek(schedule.planId);
  const placement = computePlacement(daysByWeek, schedule.startDate, restWeekdays);

  const existingCalDays = await db.calendarDays.where("planScheduleId").equals(planScheduleId).toArray();
  const byDayId = new Map(existingCalDays.map((c) => [c.dayId, c]));

  await db.transaction("rw", db.planSchedules, db.calendarDays, async () => {
    await db.planSchedules.update(planScheduleId, { restWeekdays });
    for (const p of placement) {
      const existing = byDayId.get(p.dayId);
      if (!existing || existing.status === "completed" || existing.manuallyMoved) continue;
      await db.calendarDays.update(existing.id, { scheduledDate: p.scheduledDate });
    }
  });
}

/**
 * Retargets a single day to a new date, independent of every other day in its
 * schedule. If a training day is moved onto a date already holding a *rest* day
 * from the same schedule, that rest placement is dropped — the user is choosing
 * to train that day. (Opposite-schedule collisions are left alone; the day
 * panel warns about those separately.)
 */
export async function moveCalendarDay(calendarDayId: string, newDate: string): Promise<void> {
  const moving = await db.calendarDays.get(calendarDayId);
  if (!moving) return;
  const movingDay = await db.days.get(moving.dayId);

  await db.transaction("rw", db.calendarDays, db.days, async () => {
    await db.calendarDays.update(calendarDayId, { scheduledDate: newDate, manuallyMoved: true });

    if (movingDay?.kind !== "training") return;
    const sameDate = await db.calendarDays.where("scheduledDate").equals(newDate).toArray();
    for (const other of sameDate) {
      if (other.id === calendarDayId || other.planScheduleId !== moving.planScheduleId) continue;
      const otherDay = await db.days.get(other.dayId);
      if (otherDay?.kind === "rest") await db.calendarDays.delete(other.id);
    }
  });
}

const MANUAL_REST_PREFIX = "mrest";

export async function getManualRestDays(startISO: string, endISO: string): Promise<ManualRestDayRecord[]> {
  return db.manualRestDays.where("date").between(startISO, endISO, true, true).toArray();
}

export async function isManualRestDay(dateISO: string): Promise<boolean> {
  return (await db.manualRestDays.where("date").equals(dateISO).count()) > 0;
}

export async function addManualRestDay(dateISO: string): Promise<void> {
  const existing = await db.manualRestDays.where("date").equals(dateISO).first();
  if (existing) return;
  await db.manualRestDays.add({ id: `${MANUAL_REST_PREFIX}_${dateISO}`, date: dateISO, createdAt: new Date().toISOString() });
}

export async function removeManualRestDay(dateISO: string): Promise<void> {
  const rows = await db.manualRestDays.where("date").equals(dateISO).toArray();
  await db.manualRestDays.bulkDelete(rows.map((r) => r.id));
}

/**
 * Removes a single day's calendar placement — e.g. it's being dropped
 * entirely this week, not just delayed. The underlying plan day and its
 * exercises aren't touched, only unreachable from the calendar until the
 * plan is rescheduled.
 */
export async function removeCalendarDay(calendarDayId: string): Promise<void> {
  await db.calendarDays.delete(calendarDayId);
}

/** Every calendar day (any schedule) landing on this exact date — used to warn before moving a day onto an already-occupied one. */
export async function getCalendarDaysOnDate(dateISO: string): Promise<CalendarDayRecord[]> {
  return db.calendarDays.where("scheduledDate").equals(dateISO).toArray();
}

/** All calendar days landing within [startISO, endISO], inclusive — for rendering a grid range. */
export async function getCalendarDaysInRange(startISO: string, endISO: string): Promise<CalendarDayRecord[]> {
  return db.calendarDays.where("scheduledDate").between(startISO, endISO, true, true).toArray();
}

export async function markDayStatus(calendarDayId: string, status: CalendarDayRecord["status"]): Promise<void> {
  await db.calendarDays.update(calendarDayId, { status });
}

/**
 * Count of completed training days landing within [startISO, endISO] — used by
 * the Goals view's weekly-frequency progress. Counts completed plan training
 * days plus completed hand-built workouts, deduplicated by date so a
 * from-scratch workout logged on a scheduled training day isn't counted twice.
 */
export async function getCompletedTrainingDaysInRange(startISO: string, endISO: string): Promise<number> {
  const calDays = await getCalendarDaysInRange(startISO, endISO);
  const completed = calDays.filter((c) => c.status === "completed");

  const completedDates = new Set<string>();
  if (completed.length > 0) {
    const dayIds = [...new Set(completed.map((c) => c.dayId))];
    const days = await db.days.bulkGet(dayIds);
    const kindByDayId = new Map(days.filter((d): d is NonNullable<typeof d> => !!d).map((d) => [d.id, d.kind]));
    for (const c of completed) {
      if (kindByDayId.get(c.dayId) === "training") completedDates.add(c.scheduledDate);
    }
  }

  const customWorkouts = await getCustomWorkoutsInRange(startISO, endISO);
  for (const w of customWorkouts) {
    if (w.status === "completed") completedDates.add(w.date);
  }

  return completedDates.size;
}

/**
 * Marks every calendar placement carrying this DayRecord "completed" and
 * stamps `endedAt` — called on every "Finish" tap in WorkoutLogView, not just
 * the first. Usually there's exactly one placement, but if the same plan was
 * ever scheduled more than once without removing the earlier placement, all
 * of them get marked rather than an arbitrary one. Always re-stamps `endedAt`
 * even if already completed, so reopening a finished day to log more and
 * hitting Finish again extends its recorded duration.
 */
export async function markDayCompletedByDayId(dayId: string): Promise<void> {
  const rows = await db.calendarDays.where("dayId").equals(dayId).toArray();
  if (rows.length === 0) return;
  const endedAt = new Date().toISOString();
  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of rows) {
      await db.calendarDays.update(r.id, { status: "completed", endedAt });
    }
  });
}

/**
 * "Cancel Workout" for a plan day — full-day discard: deletes every performed
 * set logged for this day's exercises regardless of when it was logged (not
 * just this session's), and reverts the day back to "scheduled" if logging
 * had auto-completed it. Simpler than a session-scoped undo, at the cost of
 * also destroying older edits if this day was reopened and canceled later.
 */
export async function cancelWorkoutDay(dayId: string): Promise<void> {
  const exercises = await db.exercises.where("dayId").equals(dayId).toArray();
  const exerciseIds = exercises.map((e) => e.id);
  const performedSets =
    exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
  const calendarRows = await db.calendarDays.where("dayId").equals(dayId).toArray();
  const toRevert = calendarRows.filter((r) => r.status === "completed");

  await db.transaction("rw", [db.performedSets, db.calendarDays], async () => {
    await db.performedSets.bulkDelete(performedSets.map((p) => p.id));
    for (const r of toRevert) {
      await db.calendarDays.update(r.id, { status: "scheduled" });
    }
  });
}

/** Pushes every not-yet-completed day in this schedule from fromDate onward forward by shiftDays. */
export async function shiftScheduleForward(planScheduleId: string, fromDate: string, shiftDays: number): Promise<void> {
  const rows = await db.calendarDays.where("planScheduleId").equals(planScheduleId).toArray();
  const toShift = rows.filter((r) => r.status !== "completed" && r.scheduledDate >= fromDate);
  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of toShift) {
      await db.calendarDays.update(r.id, { scheduledDate: addDaysISO(r.scheduledDate, shiftDays) });
    }
  });
}

/**
 * Of the given plan DayRecord ids, which ones have at least one exercise
 * marked as a 1RM test (`ExerciseRecord.isOneRepMaxTest`) — drives the
 * calendar grid's trophy badge. No separate day-level flag exists; this is
 * derived from the already-persisted per-exercise flag each time.
 */
export async function getOneRepMaxTestDayIds(dayIds: string[]): Promise<Set<string>> {
  if (dayIds.length === 0) return new Set();
  const exercises = await db.exercises.where("dayId").anyOf(dayIds).toArray();
  return new Set(exercises.filter((e) => e.isOneRepMaxTest).map((e) => e.dayId));
}
