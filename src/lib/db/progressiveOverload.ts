import { db } from "./database";
import type { PerformedSetRecord } from "./schema";

export interface BestSet {
  weight: number;
  reps: number;
  rpe: number;
}

export interface SessionRollup {
  date: string;
  /** Best (max) e1RM among the day's working sets that had a logged RPE. Null if none did. */
  sessionE1RM: number | null;
  /** The set that produced sessionE1RM. Null alongside sessionE1RM. */
  bestSet: BestSet | null;
  sessionVolumeLoad: number;
  /** Count of working sets logged at RPE >= 7, regardless of whether they had weight/reps for e1RM. */
  sessionHardSets: number;
}

export function parseNum(value: string | null | undefined): number | null {
  if (!value) return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/** Epley 1RM adjusted for effort: RIR = 10 - RPE, e1RM = weight * (1 + (reps + RIR) / 30). */
export function estimateE1RM(weight: number, reps: number, rpe: number): number {
  const rir = 10 - rpe;
  return weight * (1 + (reps + rir) / 30);
}

/**
 * Every logged instance of an exact exercise title, dated by its plan day's
 * calendar placement or its from-scratch workout's date — same identity rule
 * as exerciseHistory's "last time you did this" (trimmed/case-insensitive
 * exact match, no fuzzy matching).
 */
async function getExerciseIdsByDate(exerciseName: string): Promise<Map<string, string[]>> {
  const normalized = exerciseName.trim().toLowerCase();
  const byDate = new Map<string, string[]>();
  if (!normalized) return byDate;

  const [allExercises, allCalendarDays, allCustomExercises, allCustomWorkouts] = await Promise.all([
    db.exercises.toArray(),
    db.calendarDays.toArray(),
    db.customExercises.toArray(),
    db.customWorkouts.toArray(),
  ]);

  const calendarDayByDayId = new Map(allCalendarDays.map((c) => [c.dayId, c]));
  const customWorkoutById = new Map(allCustomWorkouts.map((w) => [w.id, w]));

  function add(date: string, exerciseId: string) {
    const list = byDate.get(date) ?? [];
    list.push(exerciseId);
    byDate.set(date, list);
  }

  for (const ex of allExercises) {
    if (ex.name.trim().toLowerCase() !== normalized) continue;
    const calDay = calendarDayByDayId.get(ex.dayId);
    if (calDay) add(calDay.scheduledDate, ex.id);
  }
  for (const ex of allCustomExercises) {
    if (ex.name.trim().toLowerCase() !== normalized) continue;
    const workout = customWorkoutById.get(ex.customWorkoutId);
    if (workout) add(workout.date, ex.id);
  }

  return byDate;
}

export function rollupSession(date: string, sets: PerformedSetRecord[]): SessionRollup | null {
  let sessionVolumeLoad = 0;
  let sessionHardSets = 0;
  let sessionE1RM: number | null = null;
  let bestSet: BestSet | null = null;
  let hasAnyLoggedSet = false;

  for (const s of sets) {
    // Warm-ups don't count toward Strength Index — working and drop sets do.
    // A record from before `setRole` existed has none, treated as "working"
    // so old history's numbers are unaffected.
    if ((s.setRole ?? "working") === "warmup") continue;
    // An unchecked set was never actually done — exclude it even if weight/
    // reps/RPE are filled in. A record from before `completed` existed has no
    // value, treated as done so old history's numbers are unaffected.
    if (!(s.completed ?? true)) continue;

    const weight = parseNum(s.weight);
    const reps = parseNum(s.reps);
    const rpe = parseNum(s.rpe);

    if (weight !== null && weight > 0 && reps !== null && reps > 0) {
      hasAnyLoggedSet = true;
      sessionVolumeLoad += weight * reps;

      if (rpe !== null) {
        if (rpe >= 7) sessionHardSets += 1;
        const e1rm = estimateE1RM(weight, reps, rpe);
        if (sessionE1RM === null || e1rm > sessionE1RM) {
          sessionE1RM = e1rm;
          bestSet = { weight, reps, rpe };
        }
      }
    }
  }

  if (!hasAnyLoggedSet) return null;
  return { date, sessionE1RM, bestSet, sessionVolumeLoad, sessionHardSets };
}

/**
 * Session-by-session rollups (oldest first) for every logged working set of
 * this exact exercise title, powering the Progressive Overload / e1RM trend
 * drill-in. This is a separate, session-by-session estimate computed purely
 * from logged sets — it never reads from or writes to the official tested-1RM
 * system (trainingMaxes / planStartingMaxes), which stays the sole source for
 * plan-to-plan prescribed loads.
 */
export async function getSessionRollupsForExercise(exerciseName: string): Promise<SessionRollup[]> {
  const idsByDate = await getExerciseIdsByDate(exerciseName);
  const allExerciseIds = Array.from(idsByDate.values()).flat();
  if (allExerciseIds.length === 0) return [];

  const dateByExerciseId = new Map<string, string>();
  for (const [date, ids] of idsByDate) for (const id of ids) dateByExerciseId.set(id, date);

  const performedSets = await db.performedSets.where("exerciseId").anyOf(allExerciseIds).toArray();
  const setsByDate = new Map<string, PerformedSetRecord[]>();
  for (const s of performedSets) {
    const date = dateByExerciseId.get(s.exerciseId);
    if (!date) continue;
    const list = setsByDate.get(date) ?? [];
    list.push(s);
    setsByDate.set(date, list);
  }

  const rollups: SessionRollup[] = [];
  for (const [date, sets] of setsByDate) {
    const rollup = rollupSession(date, sets);
    if (rollup) rollups.push(rollup);
  }

  return rollups.sort((a, b) => a.date.localeCompare(b.date));
}
