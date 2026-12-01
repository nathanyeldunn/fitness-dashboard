import { db } from "./database";
import { archiveAttempt } from "./archiveDay";
import { todayISO } from "../dateUtils";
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

const SETTINGS_ID = "singleton";

export async function getCalendarSettings(): Promise<CalendarSettingsRecord> {
  const existing = await db.calendarSettings.get(SETTINGS_ID);
  return existing ?? { id: SETTINGS_ID, defaultRestWeekdays: [] };
}

export async function setDefaultRestWeekdays(weekdays: number[]): Promise<void> {
  await db.calendarSettings.put({ ...(await getCalendarSettings()), defaultRestWeekdays: weekdays });
}

export async function getPlanSchedules(): Promise<PlanScheduleRecord[]> {
  return db.planSchedules.orderBy("order").toArray();
}

/**
 * Removes a plan from the queue — e.g. the plan was aborted partway through
 * and a new one is starting instead. Days that were completed or have logged
 * sets stay on the calendar and in History, archived so that adding the plan
 * again starts every day empty. Untouched days are removed. The imported plan
 * and training maxes are left alone.
 */
export async function unschedulePlan(planScheduleId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.planSchedules, db.calendarDays, db.days, db.exercises, db.performedSets, db.trainingMaxes],
    async () => {
      const calDays = await db.calendarDays.where("planScheduleId").equals(planScheduleId).toArray();
      for (const cd of calDays) {
        const day = await db.days.get(cd.dayId);
        // Already a frozen attempt (from an earlier restart): it stays as it is.
        if (day?.archived) continue;
        const exerciseIds = (await db.exercises.where("dayId").equals(cd.dayId).primaryKeys()) as string[];
        const hasSets = (await db.performedSets.where("exerciseId").anyOf(exerciseIds).count()) > 0;
        // If the same plan was queued twice, the other placement still owns the day's sets.
        const sharedDay = (await db.calendarDays.where("dayId").equals(cd.dayId).count()) > 1;
        if (!day || sharedDay || (cd.status !== "completed" && !hasSets)) {
          await db.calendarDays.delete(cd.id);
          continue;
        }
        if (cd.status !== "completed") await db.calendarDays.update(cd.id, { status: "skipped" });
        await archiveAttempt(cd, day);
      }
      await db.planSchedules.delete(planScheduleId);
    },
  );
}

/**
 * Adds a plan to the workout queue. Only its training days are queued (rest is
 * the user's rest weekdays, not a plan item), and none gets a calendar date
 * until it's actually logged — `scheduledDate` here is just a placeholder.
 */
export async function schedulePlan(planId: string): Promise<string> {
  const [weeks, allDays, existing] = await Promise.all([
    db.weeks.where("planId").equals(planId).sortBy("order"),
    db.days.where("planId").equals(planId).sortBy("order"),
    getPlanSchedules(),
  ]);
  const today = todayISO();

  const scheduleId = makeId("psched");
  const schedule: PlanScheduleRecord = {
    id: scheduleId,
    planId,
    startDate: today,
    order: existing.length,
    restWeekdays: [],
  };

  const calendarDays: CalendarDayRecord[] = weeks.flatMap((w) =>
    allDays
      .filter((d) => d.weekId === w.id && d.kind === "training" && !d.archived)
      .map((d) => ({
        id: makeId("cald"),
        planScheduleId: scheduleId,
        dayId: d.id,
        scheduledDate: today,
        status: "scheduled" as const,
        manuallyMoved: false,
      })),
  );

  await db.transaction("rw", db.planSchedules, db.calendarDays, async () => {
    await db.planSchedules.add(schedule);
    await db.calendarDays.bulkAdd(calendarDays);
  });

  return scheduleId;
}

/** True if any set has ever been logged against any day this schedule placed — the guard for what counts as "not started yet" (Phase D3). */
async function scheduleHasLoggedSets(planScheduleId: string): Promise<boolean> {
  const calDays = await db.calendarDays.where("planScheduleId").equals(planScheduleId).toArray();
  if (calDays.length === 0) return false;
  const dayIds = calDays.map((c) => c.dayId);
  const exercises = await db.exercises.where("dayId").anyOf(dayIds).toArray();
  if (exercises.length === 0) return false;
  const count = await db.performedSets.where("exerciseId").anyOf(exercises.map((e) => e.id)).count();
  return count > 0;
}

export interface ReorderableSchedule {
  schedule: PlanScheduleRecord;
  planName: string;
  /** Training days in the plan's queue. */
  dayCount: number;
}

/**
 * Every schedule eligible for reordering: nothing has been logged against it
 * yet. A plan you're mid-way through never gets shuffled out from under you.
 */
export async function getReorderableSchedules(): Promise<ReorderableSchedule[]> {
  const [schedules, plans] = await Promise.all([getPlanSchedules(), db.plans.toArray()]);
  const planById = new Map(plans.map((p) => [p.id, p]));

  const result: ReorderableSchedule[] = [];
  for (const schedule of schedules) {
    const plan = planById.get(schedule.planId);
    if (!plan) continue;
    if (await scheduleHasLoggedSets(schedule.id)) continue;
    const dayCount = await db.calendarDays.where("planScheduleId").equals(schedule.id).count();
    result.push({ schedule, planName: plan.name, dayCount });
  }
  return result.sort((a, b) => a.schedule.order - b.schedule.order);
}

/**
 * Persists a new relative order for exactly this set of (already-filtered
 * eligible) schedules by permuting the order slots they already hold, so
 * schedules outside the set (e.g. a plan in progress) keep their position.
 */
export async function setScheduleOrder(orderedScheduleIds: string[]): Promise<void> {
  await db.transaction("rw", db.planSchedules, async () => {
    const rows = await db.planSchedules.bulkGet(orderedScheduleIds);
    const slots = rows.filter((r): r is PlanScheduleRecord => !!r).map((r) => r.order).sort((a, b) => a - b);
    for (let i = 0; i < orderedScheduleIds.length; i++) {
      await db.planSchedules.update(orderedScheduleIds[i], { order: slots[i] ?? i });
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

/** All calendar days landing within [startISO, endISO], inclusive — for rendering a grid range. */
export async function getCalendarDaysInRange(startISO: string, endISO: string): Promise<CalendarDayRecord[]> {
  return db.calendarDays.where("scheduledDate").between(startISO, endISO, true, true).toArray();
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
  const today = todayISO();
  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of rows) {
      // A day finished ahead of its projected date happened today, not later.
      const scheduledDate = r.scheduledDate > today ? today : r.scheduledDate;
      await db.calendarDays.update(r.id, { status: "completed", endedAt, scheduledDate });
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
