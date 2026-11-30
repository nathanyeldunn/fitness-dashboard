import { db } from "./database";
import { todayISO } from "../dateUtils";
import { getPlanSchedules } from "./calendar";
import { planRestart } from "../planRestart";
import { archiveAttempt } from "./archiveDay";
import type { CalendarDayRecord, DayRecord, PlanRecord, PlanScheduleRecord, WeekRecord } from "./schema";

/**
 * Queue-based plan progression. A scheduled plan is an ordered queue of its
 * training days; the "pointer" is simply the first unresolved (status
 * "scheduled") day in plan order — nothing extra is stored. Unresolved days
 * have no calendar date: a day only lands on a date when it's actually
 * logged, and a skipped day leaves the queue without touching the calendar.
 * Plan "rest" days are not queue items — rest is the user's rest weekdays.
 */

interface Row {
  cd: CalendarDayRecord;
  day: DayRecord;
  week: WeekRecord;
}

/** All of a schedule's training-day rows in plan order (week order, then day order). */
async function loadRows(scheduleId: string, planId: string): Promise<Row[]> {
  const [cds, weeks, days] = await Promise.all([
    db.calendarDays.where("planScheduleId").equals(scheduleId).toArray(),
    db.weeks.where("planId").equals(planId).toArray(),
    db.days.where("planId").equals(planId).toArray(),
  ]);
  const weekById = new Map(weeks.map((w) => [w.id, w]));
  const dayById = new Map(days.map((d) => [d.id, d]));
  const rows: Row[] = [];
  for (const cd of cds) {
    const day = dayById.get(cd.dayId);
    const week = day ? weekById.get(day.weekId) : undefined;
    if (day && week && day.kind === "training" && !day.archived) rows.push({ cd, day, week });
  }
  return rows.sort((a, b) => a.week.order - b.week.order || a.day.order - b.day.order);
}

const isUnresolved = (r: Row) => r.cd.status === "scheduled";

interface ActiveSchedule {
  schedule: PlanScheduleRecord;
  plan: PlanRecord;
  rows: Row[];
}

/** The first schedule (in chain order) that still has an unresolved training day. */
async function getActiveSchedule(): Promise<ActiveSchedule | null> {
  const schedules = await getPlanSchedules();
  for (const schedule of schedules) {
    const plan = await db.plans.get(schedule.planId);
    if (!plan) continue;
    const rows = await loadRows(schedule.id, schedule.planId);
    if (rows.some(isUnresolved)) return { schedule, plan, rows };
  }
  return null;
}

export interface LogOptionDay {
  calendarDayId: string;
  dayId: string;
  label: string;
  weekLabel: string;
}

export interface LogMenuData {
  planName: string;
  next: LogOptionDay;
  /** Unresolved training days left in the next-up day's week (what "skip to next week" would skip). */
  weekRemaining: LogOptionDay[];
  /** Every unresolved training day in the active plan, in plan order, for "pick any day". */
  pickable: LogOptionDay[];
}

function toOption(r: Row): LogOptionDay {
  return {
    calendarDayId: r.cd.id,
    dayId: r.day.id,
    label: r.day.label,
    weekLabel: r.week.label,
  };
}

export async function getLogMenuData(): Promise<LogMenuData | null> {
  const active = await getActiveSchedule();
  if (!active) return null;
  const pending = active.rows.filter(isUnresolved);
  const next = pending[0];

  return {
    planName: active.plan.name,
    next: toOption(next),
    weekRemaining: pending.filter((r) => r.week.id === next.week.id).map(toOption),
    pickable: pending.map(toOption),
  };
}

/** Puts a queued day on the date it was actually trained; it stays unresolved until the workout is finished. */
async function assign(row: Row, dateISO: string): Promise<string> {
  await db.calendarDays.update(row.cd.id, { scheduledDate: dateISO, manuallyMoved: true });
  return row.day.id;
}

/** Logs the next plan day on `dateISO`. Returns the plan day to open. */
export async function logNextWorkout(dateISO: string): Promise<string | null> {
  const active = await getActiveSchedule();
  const target = active?.rows.find(isUnresolved);
  return target ? assign(target, dateISO) : null;
}

/** Logs a specific, possibly out-of-order, plan day on `dateISO`; the pointer stays on whatever it was. Returns the plan day to open. */
export async function logPickedDay(calendarDayId: string, dateISO: string): Promise<string | null> {
  const active = await getActiveSchedule();
  const row = active?.rows.find((r) => r.cd.id === calendarDayId);
  return row ? assign(row, dateISO) : null;
}

/** Skips the next plan day: it leaves the queue and the calendar is untouched. */
export async function skipNextDay(): Promise<void> {
  const active = await getActiveSchedule();
  const target = active?.rows.find(isUnresolved);
  if (target) await db.calendarDays.update(target.cd.id, { status: "skipped" });
}

/** Skips every unresolved day left in the next-up day's week, so the pointer lands on the following week. */
export async function skipToNextWeek(): Promise<number> {
  const active = await getActiveSchedule();
  const target = active?.rows.find(isUnresolved);
  if (!active || !target) return 0;
  const weekRows = active.rows.filter((r) => r.week.id === target.week.id && isUnresolved(r));
  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of weekRows) await db.calendarDays.update(r.cd.id, { status: "skipped" });
  });
  return weekRows.length;
}

export interface OutlineDay extends LogOptionDay {
  status: "done" | "skipped" | "queued";
  isNext: boolean;
}

export interface PlanOutline {
  scheduleId: string;
  planName: string;
  days: OutlineDay[];
}

/** Every scheduled plan with all of its training days, finished or not — the "move my place" picker. */
export async function getPlanOutlines(): Promise<{ outlines: PlanOutline[]; activeScheduleId: string | null }> {
  const active = await getActiveSchedule();
  const nextId = active?.rows.find(isUnresolved)?.cd.id;
  const outlines: PlanOutline[] = [];
  for (const schedule of await getPlanSchedules()) {
    const plan = await db.plans.get(schedule.planId);
    if (!plan) continue;
    const rows = await loadRows(schedule.id, schedule.planId);
    outlines.push({
      scheduleId: schedule.id,
      planName: plan.name,
      days: rows.map((r) => ({
        ...toOption(r),
        status: r.cd.status === "completed" ? "done" : r.cd.status === "skipped" ? "skipped" : "queued",
        isNext: r.cd.id === nextId,
      })),
    });
  }
  return { outlines, activeScheduleId: active?.schedule.id ?? outlines[outlines.length - 1]?.scheduleId ?? null };
}

/** Reopens a finished day: the old attempt is archived and the original day goes back into the queue empty. */
async function reopenDay({ cd, day }: Row): Promise<void> {
  await archiveAttempt(cd, day);
  await db.calendarDays.add({
    id: `cald_${crypto.randomUUID()}`,
    planScheduleId: cd.planScheduleId,
    dayId: day.id,
    scheduledDate: todayISO(),
    status: "scheduled",
    manuallyMoved: false,
  });
}

/** Makes the chosen day the next workout, moving backward or forward through the queue (rules in planRestart). */
export async function startPlanFromDay(scheduleId: string, calendarDayId: string): Promise<void> {
  const schedules = await getPlanSchedules();
  await db.transaction("rw", [db.days, db.weeks, db.exercises, db.performedSets, db.trainingMaxes, db.calendarDays], async () => {
    const queue: Row[] = [];
    for (const schedule of schedules) {
      queue.push(...(await loadRows(schedule.id, schedule.planId)));
      // Later plans are left exactly as they are.
      if (schedule.id === scheduleId) break;
    }
    const change = planRestart(
      queue.map((r) => ({ id: r.cd.id, status: r.cd.status })),
      calendarDayId,
    );
    for (const id of change.skip) await db.calendarDays.update(id, { status: "skipped" });
    for (const id of change.requeue) await db.calendarDays.update(id, { status: "scheduled", manuallyMoved: false });
    const toArchive = new Set(change.archive);
    for (const row of queue) if (toArchive.has(row.cd.id)) await reopenDay(row);
  });
}
