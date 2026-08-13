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

/**
 * Finds the most recent prior calendar-scheduled day (across any plan) with
 * a same-named exercise that has logged performed sets, so the intra-workout
 * view can show "last time you did this" automatically. Matching is by exact
 * exercise name (trimmed/case-insensitive) since that's the only identity a
 * spreadsheet-parsed exercise carries — there's no cross-plan exercise ID.
 */
export async function getLastPerformanceForExercise(
  exerciseName: string,
  currentDayId: string,
): Promise<LastPerformance | null> {
  const currentCalDay = await db.calendarDays.where("dayId").equals(currentDayId).first();
  if (!currentCalDay) return null;

  const normalizedName = exerciseName.trim().toLowerCase();
  const allExercises = await db.exercises.toArray();
  const matches = allExercises.filter((e) => e.dayId !== currentDayId && e.name.trim().toLowerCase() === normalizedName);
  if (matches.length === 0) return null;

  const allCalendarDays = await db.calendarDays.toArray();
  const calendarDayByDayId = new Map(allCalendarDays.map((c) => [c.dayId, c]));

  let bestScheduledDate: string | null = null;
  let bestExerciseId: string | null = null;
  for (const ex of matches) {
    const calDay = calendarDayByDayId.get(ex.dayId);
    if (!calDay || calDay.scheduledDate >= currentCalDay.scheduledDate) continue;
    if (!bestScheduledDate || calDay.scheduledDate > bestScheduledDate) {
      bestScheduledDate = calDay.scheduledDate;
      bestExerciseId = ex.id;
    }
  }
  if (!bestScheduledDate || !bestExerciseId) return null;

  const sets = await db.performedSets.where("exerciseId").equals(bestExerciseId).sortBy("setNumber");
  const loggedSets = sets.filter((s) => s.weight || s.reps);
  if (loggedSets.length === 0) return null;

  return {
    scheduledDate: bestScheduledDate,
    sets: loggedSets.map((s) => ({ setNumber: s.setNumber, weight: s.weight, reps: s.reps })),
  };
}
