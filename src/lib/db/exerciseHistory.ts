import { db } from "./database";

export interface LastPerformanceSet {
  setNumber: number;
  weight: string | null;
  reps: string | null;
}

export interface LastPerformance {
  scheduledDate: string;
  sets: LastPerformanceSet[];
}

export interface DatedExercise {
  exerciseId: string;
  name: string;
  date: string;
}

/**
 * Every exercise (plan-parsed or hand-built) that carries a real calendar date,
 * flattened to {exerciseId, name, date}. Plan exercises get their date from the
 * calendar placement of their day; custom exercises from their workout's date.
 * Matching across plans/workouts is by exact trimmed/case-insensitive name —
 * the only identity a spreadsheet-parsed exercise carries.
 */
export async function getDatedExercises(): Promise<DatedExercise[]> {
  const [allExercises, allCalendarDays, allCustomExercises, allCustomWorkouts] = await Promise.all([
    db.exercises.toArray(),
    db.calendarDays.toArray(),
    db.customExercises.toArray(),
    db.customWorkouts.toArray(),
  ]);

  const calendarDayByDayId = new Map(allCalendarDays.map((c) => [c.dayId, c]));
  const customWorkoutById = new Map(allCustomWorkouts.map((w) => [w.id, w]));

  const out: DatedExercise[] = [];
  for (const ex of allExercises) {
    const calDay = calendarDayByDayId.get(ex.dayId);
    if (calDay) out.push({ exerciseId: ex.id, name: ex.name, date: calDay.scheduledDate });
  }
  for (const ex of allCustomExercises) {
    const workout = customWorkoutById.get(ex.customWorkoutId);
    if (workout) out.push({ exerciseId: ex.id, name: ex.name, date: workout.date });
  }
  return out;
}

async function findLastPerformance(
  exerciseName: string,
  beforeDate: string,
  excludeExerciseId: string,
): Promise<LastPerformance | null> {
  const normalizedName = exerciseName.trim().toLowerCase();
  if (!normalizedName) return null;

  const dated = await getDatedExercises();
  let bestDate: string | null = null;
  let bestExerciseId: string | null = null;
  for (const d of dated) {
    if (d.exerciseId === excludeExerciseId) continue;
    if (d.name.trim().toLowerCase() !== normalizedName) continue;
    if (d.date >= beforeDate) continue;
    if (!bestDate || d.date > bestDate) {
      bestDate = d.date;
      bestExerciseId = d.exerciseId;
    }
  }
  if (!bestDate || !bestExerciseId) return null;

  const sets = await db.performedSets.where("exerciseId").equals(bestExerciseId).sortBy("setNumber");
  const loggedSets = sets.filter((s) => s.weight || s.reps);
  if (loggedSets.length === 0) return null;

  return {
    scheduledDate: bestDate,
    sets: loggedSets.map((s) => ({ setNumber: s.setNumber, weight: s.weight, reps: s.reps })),
  };
}

/**
 * Most recent prior logged performance of a same-named exercise before the
 * calendar-scheduled date of `currentDayId` — powers the plan intra-workout
 * view's automatic "last time you did this".
 */
export async function getLastPerformanceForExercise(
  exerciseName: string,
  currentDayId: string,
): Promise<LastPerformance | null> {
  const currentCalDay = await db.calendarDays.where("dayId").equals(currentDayId).first();
  if (!currentCalDay) return null;
  const currentExercise = await db.exercises
    .where("dayId")
    .equals(currentDayId)
    .and((e) => e.name.trim().toLowerCase() === exerciseName.trim().toLowerCase())
    .first();
  return findLastPerformance(exerciseName, currentCalDay.scheduledDate, currentExercise?.id ?? "");
}

/** Same lookup for a hand-built workout's exercise, keyed by the workout's date. */
export async function getLastPerformanceBeforeDate(
  exerciseName: string,
  beforeDate: string,
  excludeExerciseId: string,
): Promise<LastPerformance | null> {
  return findLastPerformance(exerciseName, beforeDate, excludeExerciseId);
}
