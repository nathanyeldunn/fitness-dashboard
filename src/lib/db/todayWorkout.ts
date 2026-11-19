import { db } from "./database";
import { getLogMenuData, logNextWorkout } from "./planPointer";
import type { ExerciseRecord } from "./schema";
import { todayISO } from "../dateUtils";

export interface TodayWorkout {
  /** "next" = queued plan day not yet started; "logged" = a plan day already landed on today. */
  state: "next" | "logged";
  dayId: string;
  planName: string;
  /** e.g. "Week 3" */
  weekLabel: string;
  /** Raw day label, e.g. "Day 2 · Upper". */
  dayLabel: string;
  exercises: ExerciseRecord[];
}

/** Today's plan workout: the day already logged today, else the next queued day. Null when no plan is scheduled. */
export async function getTodayWorkout(): Promise<TodayWorkout | null> {
  const today = todayISO();
  const loggedToday = (await db.calendarDays.where("scheduledDate").equals(today).toArray()).find(
    (c) => c.status === "completed",
  );
  let base: Omit<TodayWorkout, "exercises"> | null = null;
  if (loggedToday) {
    const day = await db.days.get(loggedToday.dayId);
    if (day) {
      const [week, schedule] = await Promise.all([db.weeks.get(day.weekId), db.planSchedules.get(loggedToday.planScheduleId)]);
      const plan = schedule ? await db.plans.get(schedule.planId) : undefined;
      base = {
        state: "logged",
        dayId: day.id,
        planName: plan?.name ?? "",
        weekLabel: week?.label ?? "",
        dayLabel: day.label,
      };
    }
  }
  if (!base) {
    const menu = await getLogMenuData();
    if (!menu) return null;
    base = {
      state: "next",
      dayId: menu.next.dayId,
      planName: menu.planName,
      weekLabel: menu.next.weekLabel,
      dayLabel: menu.next.label,
    };
  }
  const exercises = await db.exercises.where("dayId").equals(base.dayId).sortBy("order");
  return { ...base, exercises };
}

/** Puts the next queued day on today's date and returns the plan day to open. A day already logged today just opens. */
export async function startTodayWorkout(w: TodayWorkout): Promise<string | null> {
  if (w.state === "logged") return w.dayId;
  return logNextWorkout(todayISO());
}
