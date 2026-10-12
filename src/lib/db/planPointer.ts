import { db } from "./database";
import { addDaysISO, diffDaysISO } from "../dateUtils";
import { getCalendarSettings, getPlanSchedules } from "./calendar";
import type { CalendarDayRecord, DayRecord, PlanRecord, PlanScheduleRecord, WeekRecord } from "./schema";

/**
 * Pointer-based plan progression. A plan is an ordered list of days; the
 * "pointer" is simply the first unresolved (status "scheduled") training day
 * in plan order — nothing extra is stored. Logging or skipping resolves days
 * and re-flows everything still unresolved forward from the chosen date, so
 * future calendar dates are always a projection of "what's next."
 */

interface Row {
  cd: CalendarDayRecord;
  day: DayRecord;
  week: WeekRecord;
}

/** All of a schedule's calendar rows in plan order (week order, then day order). */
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
    if (day && week) rows.push({ cd, day, week });
  }
  return rows.sort((a, b) => a.week.order - b.week.order || a.day.order - b.day.order);
}

const isUnresolved = (r: Row) => r.cd.status === "scheduled";
const isUnresolvedTraining = (r: Row) => isUnresolved(r) && r.day.kind === "training";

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
    if (rows.some(isUnresolvedTraining)) return { schedule, plan, rows };
  }
  return null;
}

export interface LogOptionDay {
  calendarDayId: string;
  dayId: string;
  label: string;
  weekLabel: string;
  scheduledDate: string;
}

export interface LogMenuData {
  planName: string;
  next: LogOptionDay;
  /** Unresolved training days projected before the chosen date — the ones you've "fallen behind" on. */
  overdue: LogOptionDay[];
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
    scheduledDate: r.cd.scheduledDate,
  };
}

export async function getLogMenuData(dateISO: string): Promise<LogMenuData | null> {
  const active = await getActiveSchedule();
  if (!active) return null;
  const pending = active.rows.filter(isUnresolvedTraining);
  const next = pending[0];

  const overdue: Row[] = [];
  for (const r of pending) {
    if (r.cd.scheduledDate < dateISO) overdue.push(r);
    else break;
  }

  return {
    planName: active.plan.name,
    next: toOption(next),
    overdue: overdue.map(toOption),
    weekRemaining: pending.filter((r) => r.week.id === next.week.id).map(toOption),
    pickable: pending.map(toOption),
  };
}

/** True when the day sits on a date by the user's explicit choice (logged/moved by hand) rather than the projection. */
const isPinned = (r: Row) => r.cd.manuallyMoved;

/**
 * Re-projects every unresolved, unpinned day of a schedule onto dates from
 * `fromDate` forward, in plan order. Resolved days (completed/skipped/missed)
 * and pinned days keep their dates and their dates are left free of anything
 * else. Rest weekdays (schedule's own, else the calendar default) and manual
 * rest days are avoided; plan "rest" days land on the rest weekdays.
 */
async function reflowSchedule(schedule: PlanScheduleRecord, fromDate: string): Promise<void> {
  const [rows, settings, manualRests] = await Promise.all([
    loadRows(schedule.id, schedule.planId),
    getCalendarSettings(),
    db.manualRestDays.toArray(),
  ]);
  const restWeekdays = schedule.restWeekdays.length > 0 ? schedule.restWeekdays : settings.defaultRestWeekdays;
  const restSet = new Set(restWeekdays);
  const manualRestSet = new Set(manualRests.map((m) => m.date));

  const queue = rows.filter((r) => isUnresolved(r) && !isPinned(r));
  const occupied = new Set(rows.filter((r) => !queue.includes(r)).map((r) => r.cd.scheduledDate));

  const placed = new Map<string, string>();
  const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

  if (restSet.size === 0) {
    let cursor = fromDate;
    for (const r of queue) {
      for (let guard = 0; guard < 4000; guard++) {
        const blocked = occupied.has(cursor) || (r.day.kind === "training" && manualRestSet.has(cursor));
        if (!blocked) break;
        cursor = addDaysISO(cursor, 1);
      }
      placed.set(r.cd.id, cursor);
      cursor = addDaysISO(cursor, 1);
    }
  } else {
    const training = queue.filter((r) => r.day.kind === "training");
    const rest = queue.filter((r) => r.day.kind === "rest");
    let cursor = fromDate;
    for (let guard = 0; guard < 4000 && (training.length > 0 || rest.length > 0); guard++) {
      const isRestDate = restSet.has(weekdayOf(cursor)) || manualRestSet.has(cursor);
      if (!occupied.has(cursor)) {
        if (isRestDate) {
          const r = rest.shift();
          if (r) placed.set(r.cd.id, cursor);
        } else {
          const r = training.shift();
          if (r) placed.set(r.cd.id, cursor);
        }
      }
      cursor = addDaysISO(cursor, 1);
    }
  }

  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of queue) {
      const date = placed.get(r.cd.id);
      if (date && date !== r.cd.scheduledDate) await db.calendarDays.update(r.cd.id, { scheduledDate: date });
    }
  });
}

function latestDate(rows: Row[]): string | null {
  return rows.reduce<string | null>((m, r) => (m === null || r.cd.scheduledDate > m ? r.cd.scheduledDate : m), null);
}

/**
 * Re-flows one schedule from `fromDate`, then carries any not-yet-started
 * later schedules along by however far this one's end moved, preserving any
 * gap the user left between plans.
 */
async function reflowAndChain(scheduleId: string, fromDate: string, endBefore?: string | null): Promise<void> {
  const schedules = await getPlanSchedules();
  const idx = schedules.findIndex((s) => s.id === scheduleId);
  if (idx < 0) return;

  let prev = schedules[idx];
  let prevEndBefore = endBefore ?? latestDate(await loadRows(prev.id, prev.planId));
  await reflowSchedule(prev, fromDate);
  let prevEndAfter = latestDate(await loadRows(prev.id, prev.planId));

  for (const schedule of schedules.slice(idx + 1)) {
    const rows = await loadRows(schedule.id, schedule.planId);
    const endBefore = latestDate(rows);
    const started = rows.some((r) => r.cd.status !== "scheduled");
    if (started || !prevEndBefore || !prevEndAfter || schedule.startDate <= prevEndBefore) {
      // Started or deliberately overlapping — leave it, and stop carrying.
      break;
    }
    const delta = Math.max(
      diffDaysISO(prevEndBefore, prevEndAfter),
      diffDaysISO(schedule.startDate, addDaysISO(prevEndAfter, 1)),
    );
    if (delta !== 0) {
      const newStart = addDaysISO(schedule.startDate, delta);
      await db.planSchedules.update(schedule.id, { startDate: newStart });
      await reflowSchedule({ ...schedule, startDate: newStart }, newStart);
    }
    prev = schedule;
    prevEndBefore = endBefore;
    prevEndAfter = latestDate(await loadRows(schedule.id, schedule.planId));
  }
}

/** Deletes plan-rest placeholders that sit before `row` in plan order — the rest happened in real life. */
async function dropUnresolvedRestBefore(rows: Row[], row: Row): Promise<void> {
  const cutoff = rows.indexOf(row);
  const ids = rows.filter((r, i) => i < cutoff && isUnresolved(r) && r.day.kind === "rest").map((r) => r.cd.id);
  if (ids.length > 0) await db.calendarDays.bulkDelete(ids);
}

async function assign(active: ActiveSchedule, row: Row, dateISO: string, dropRestBefore: boolean, endBefore: string | null): Promise<void> {
  if (dropRestBefore) await dropUnresolvedRestBefore(active.rows, row);
  await db.calendarDays.update(row.cd.id, { scheduledDate: dateISO, manuallyMoved: true });
  await reflowAndChain(active.schedule.id, addDaysISO(dateISO, 1), endBefore);
}

/**
 * Logs the next plan day on `dateISO`. With `skipOverdue`, every day projected
 * before that date is first marked skipped (keeping its original date) and the
 * first non-overdue day is the one logged; otherwise the plan simply slides.
 * Returns the plan day to open.
 */
export async function logNextWorkout(dateISO: string, skipOverdue: boolean): Promise<string | null> {
  let active = await getActiveSchedule();
  if (!active) return null;
  const endBefore = latestDate(active.rows);
  if (skipOverdue) {
    const pending = active.rows.filter(isUnresolvedTraining);
    const overdue = pending.filter((r) => r.cd.scheduledDate < dateISO);
    await db.transaction("rw", db.calendarDays, async () => {
      for (const r of overdue) await db.calendarDays.update(r.cd.id, { status: "skipped" });
    });
    active = await getActiveSchedule();
    if (!active) return null;
  }
  const target = active.rows.find(isUnresolvedTraining);
  if (!target) return null;
  await assign(active, target, dateISO, true, endBefore);
  return target.day.id;
}

/** Logs a specific, possibly out-of-order, plan day on `dateISO`; the pointer stays on whatever it was. Returns the plan day to open. */
export async function logPickedDay(calendarDayId: string, dateISO: string): Promise<string | null> {
  const active = await getActiveSchedule();
  if (!active) return null;
  const row = active.rows.find((r) => r.cd.id === calendarDayId);
  if (!row) return null;
  await assign(active, row, dateISO, row === active.rows.find(isUnresolvedTraining), latestDate(active.rows));
  return row.day.id;
}

/** Marks the next plan day skipped on `dateISO` and moves on. */
export async function skipNextDay(dateISO: string): Promise<void> {
  const active = await getActiveSchedule();
  if (!active) return;
  const target = active.rows.find(isUnresolvedTraining);
  if (!target) return;
  const endBefore = latestDate(active.rows);
  await dropUnresolvedRestBefore(active.rows, target);
  await db.calendarDays.update(target.cd.id, { status: "skipped", scheduledDate: dateISO });
  await reflowAndChain(active.schedule.id, addDaysISO(dateISO, 1), endBefore);
}

/** Marks every unresolved day left in the next-up day's week skipped, then starts the following week the day after `dateISO`. */
export async function skipToNextWeek(dateISO: string): Promise<number> {
  const active = await getActiveSchedule();
  if (!active) return 0;
  const target = active.rows.find(isUnresolvedTraining);
  if (!target) return 0;
  const endBefore = latestDate(active.rows);
  const weekRows = active.rows.filter((r) => r.week.id === target.week.id && isUnresolved(r));
  const training = weekRows.filter((r) => r.day.kind === "training");
  await db.transaction("rw", db.calendarDays, async () => {
    for (const r of training) {
      const date = r.cd.scheduledDate <= dateISO ? r.cd.scheduledDate : dateISO;
      await db.calendarDays.update(r.cd.id, { status: "skipped", scheduledDate: date });
    }
    await db.calendarDays.bulkDelete(weekRows.filter((r) => r.day.kind === "rest").map((r) => r.cd.id));
  });
  await reflowAndChain(active.schedule.id, addDaysISO(dateISO, 1), endBefore);
  return training.length;
}
