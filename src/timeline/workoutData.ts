import { addManualRestDay, getCalendarDaysInRange, removeManualRestDay } from "../lib/db/calendar";
import { getCalendarCells } from "../lib/db/calendarCells";
import { getCustomExercises, getCustomWorkoutByDate } from "../lib/db/customWorkouts";
import { db } from "../lib/db/database";
import { getLastPerformanceForExercise, type LastPerformance } from "../lib/db/exerciseHistory";
import type { CalendarDayRecord, CustomExerciseRecord, CustomWorkoutRecord, ExerciseRecord, PerformedSetRecord } from "../lib/db/schema";
import { getTodayWorkout, type TodayWorkout } from "../lib/db/todayWorkout";
import { loadTargets, type Target } from "../components/home/targets";
import { todayISO } from "../lib/dateUtils";

export interface PlanSession {
  dayId: string;
  planId: string;
  name: string;
  /** Plan name and week. */
  context: string;
  completed: boolean;
  exercises: ExerciseRecord[];
}

export interface DayWorkout {
  /** Plan days placed on this date. */
  plans: PlanSession[];
  custom: { workout: CustomWorkoutRecord; exercises: CustomExerciseRecord[] } | null;
  /** Today only, when nothing is placed yet: the next queued plan day with its targets. */
  next: { workout: TodayWorkout; targets: Map<string, Target>; last: Map<string, LastPerformance | null> } | null;
  sets: PerformedSetRecord[];
  isRest: boolean;
}

async function toSession(cd: CalendarDayRecord): Promise<PlanSession | null> {
  const day = await db.days.get(cd.dayId);
  if (!day || day.kind !== "training") return null;
  const [week, plan, exercises] = await Promise.all([db.weeks.get(day.weekId), db.plans.get(day.planId), db.exercises.where("dayId").equals(day.id).sortBy("order")]);
  return {
    dayId: day.id,
    planId: day.planId,
    // "Day 1 · Upper" reads as "Upper", as elsewhere in the app.
    name: day.label.split("·").pop()!.trim() || day.label,
    context: [plan?.name, week?.label].filter(Boolean).join(" · "),
    completed: cd.status === "completed",
    exercises,
  };
}

export async function loadDayWorkout(date: string): Promise<DayWorkout> {
  const [calDays, customWorkout, cells] = await Promise.all([getCalendarDaysInRange(date, date), getCustomWorkoutByDate(date), getCalendarCells([date])]);
  // Finished, or started on this date (a queued day only has a real date once placed by hand).
  const placed = calDays.filter((c) => c.status === "completed" || (c.status === "scheduled" && c.manuallyMoved));
  const plans = (await Promise.all(placed.map(toSession))).filter((p): p is PlanSession => p !== null);
  const custom = customWorkout ? { workout: customWorkout, exercises: await getCustomExercises(customWorkout.id) } : null;

  let next: DayWorkout["next"] = null;
  if (date === todayISO() && plans.length === 0 && !custom) {
    const workout = await getTodayWorkout();
    if (workout) {
      const [rows, lasts] = await Promise.all([
        loadTargets(workout),
        Promise.all(workout.exercises.map(async (e) => [e.id, await getLastPerformanceForExercise(e.name, workout.dayId)] as const)),
      ]);
      next = { workout, targets: new Map(rows.map((t) => [t.id, t])), last: new Map(lasts) };
    }
  }

  const ids = [...plans.flatMap((p) => p.exercises.map((e) => e.id)), ...(custom?.exercises.map((e) => e.id) ?? [])];
  const sets = ids.length ? await db.performedSets.where("exerciseId").anyOf(ids).toArray() : [];
  return { plans, custom, next, sets, isRest: cells.get(date)?.isRest ?? false };
}

export async function setRestDay(date: string, rest: boolean): Promise<void> {
  if (rest) await addManualRestDay(date);
  else await removeManualRestDay(date);
}
