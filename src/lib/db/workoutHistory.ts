import { db } from "./database";
import type { PerformedSetRecord } from "./schema";
import { estimateE1RM, parseNum } from "./progressiveOverload";

export interface WorkoutHistoryEntry {
  /** Routes WorkoutDetailView back to the right source — exactly one of these is set. */
  dayId: string | null;
  customWorkoutId: string | null;
  date: string;
  title: string;
  /** Null if this workout finished before `endedAt` started being recorded. */
  durationMs: number | null;
  volumeLoad: number;
  prCount: number;
  /** Name of the template this workout was started from; null for plan days and from-scratch workouts. */
  templateName: string | null;
}

interface DatedSet {
  exerciseName: string;
  date: string;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
}

/** Same "did this set actually count" rule as progressiveOverload's rollupSession: not a warm-up, and not left unchecked. */
function countsForRollup(s: PerformedSetRecord): boolean {
  return (s.setRole ?? "working") !== "warmup" && (s.completed ?? true);
}

function toDatedSet(exerciseName: string, date: string, s: PerformedSetRecord): DatedSet {
  return {
    exerciseName: exerciseName.trim().toLowerCase(),
    date,
    weight: parseNum(s.weight),
    reps: parseNum(s.reps),
    rpe: parseNum(s.rpe),
  };
}

function singleSetVolume(s: DatedSet): number | null {
  if (s.weight === null || s.weight <= 0 || s.reps === null || s.reps <= 0) return null;
  return s.weight * s.reps;
}

function singleSetE1RM(s: DatedSet): number | null {
  if (s.weight === null || s.reps === null || s.rpe === null) return null;
  const vol = singleSetVolume(s);
  if (vol === null) return null;
  return estimateE1RM(s.weight, s.reps, s.rpe);
}

/**
 * For each exercise name, the best e1RM and best single-set volume ever
 * logged strictly before `date` — the baseline a same-day set has to beat to
 * count as a PR. "Strictly before" so a workout is judged against everything
 * that came before it, never against its own sets.
 */
function priorBests(allSets: DatedSet[], date: string): Map<string, { bestE1RM: number; bestVolume: number }> {
  const best = new Map<string, { bestE1RM: number; bestVolume: number }>();
  for (const s of allSets) {
    if (s.date >= date) continue;
    const e1rm = singleSetE1RM(s);
    const vol = singleSetVolume(s);
    const existing = best.get(s.exerciseName) ?? { bestE1RM: -Infinity, bestVolume: -Infinity };
    if (e1rm !== null && e1rm > existing.bestE1RM) existing.bestE1RM = e1rm;
    if (vol !== null && vol > existing.bestVolume) existing.bestVolume = vol;
    best.set(s.exerciseName, existing);
  }
  return best;
}

/**
 * Number of distinct exercises in `daySets` that hit a new best-ever e1RM or
 * best-ever single-set volume, judged against everything logged strictly
 * before `date`. A first-ever logged instance of an exercise is never a PR —
 * there's no prior record for it to beat. Capped at one PR credited per
 * exercise per workout, regardless of how many of its sets individually
 * qualify (three exercises each hitting a new best = "3 PRs").
 */
function countPRs(allSets: DatedSet[], date: string, daySets: DatedSet[]): number {
  const bests = priorBests(allSets, date);
  const prExercises = new Set<string>();
  for (const s of daySets) {
    const prior = bests.get(s.exerciseName);
    if (!prior) continue;
    const e1rm = singleSetE1RM(s);
    const vol = singleSetVolume(s);
    if ((e1rm !== null && e1rm > prior.bestE1RM) || (vol !== null && vol > prior.bestVolume)) {
      prExercises.add(s.exerciseName);
    }
  }
  return prExercises.size;
}

/** Earliest `updatedAt` among a day's logged sets — this workout's de-facto start time, same derivation WorkoutLogView uses for the elapsed clock. */
function earliestUpdatedAt(sets: PerformedSetRecord[]): string | null {
  if (sets.length === 0) return null;
  return sets.reduce((min, s) => (s.updatedAt < min ? s.updatedAt : min), sets[0].updatedAt);
}

function durationBetween(startedAt: string | null, endedAt: string | null | undefined): number | null {
  if (!startedAt || !endedAt) return null;
  return new Date(endedAt).getTime() - new Date(startedAt).getTime();
}

/**
 * Reverse-chronological feed of every completed workout (plan day or
 * from-scratch), each with duration/volume/PR count — powers the History
 * tab. Volume and PR count are computed retroactively over all logged
 * history; duration is null for anything finished before `endedAt` started
 * being recorded (see CalendarDayRecord.endedAt / CustomWorkoutRecord.endedAt).
 */
export async function getWorkoutHistory(): Promise<WorkoutHistoryEntry[]> {
  const [days, exercises, calendarDays, customExercises, customWorkouts, performedSets] = await Promise.all([
    db.days.toArray(),
    db.exercises.toArray(),
    db.calendarDays.toArray(),
    db.customExercises.toArray(),
    db.customWorkouts.toArray(),
    db.performedSets.toArray(),
  ]);

  const dayById = new Map(days.map((d) => [d.id, d]));
  const calendarDayByDayId = new Map(calendarDays.map((c) => [c.dayId, c]));
  const customWorkoutById = new Map(customWorkouts.map((w) => [w.id, w]));
  const performedByExerciseId = new Map<string, PerformedSetRecord[]>();
  for (const s of performedSets) {
    const list = performedByExerciseId.get(s.exerciseId) ?? [];
    list.push(s);
    performedByExerciseId.set(s.exerciseId, list);
  }

  // Every completed working/drop set app-wide, dated and named, regardless of
  // its day's completion status — same scope progressiveOverload.ts already
  // uses for Strength Index, so PR baselines match what Records already shows.
  const allDatedSets: DatedSet[] = [];
  for (const ex of exercises) {
    const calDay = calendarDayByDayId.get(ex.dayId);
    if (!calDay) continue;
    for (const s of performedByExerciseId.get(ex.id) ?? []) {
      if (countsForRollup(s)) allDatedSets.push(toDatedSet(ex.name, calDay.scheduledDate, s));
    }
  }
  for (const ex of customExercises) {
    const workout = customWorkoutById.get(ex.customWorkoutId);
    if (!workout) continue;
    for (const s of performedByExerciseId.get(ex.id) ?? []) {
      if (countsForRollup(s)) allDatedSets.push(toDatedSet(ex.name, workout.date, s));
    }
  }

  const entries: WorkoutHistoryEntry[] = [];

  for (const calDay of calendarDays) {
    if (calDay.status !== "completed") continue;
    const day = dayById.get(calDay.dayId);
    if (!day || day.kind !== "training") continue;

    const dayExercises = exercises.filter((ex) => ex.dayId === day.id);
    const rawSets = dayExercises.flatMap((ex) => performedByExerciseId.get(ex.id) ?? []).filter(countsForRollup);
    if (rawSets.length === 0) continue;

    const datedSets = dayExercises.flatMap((ex) =>
      (performedByExerciseId.get(ex.id) ?? []).filter(countsForRollup).map((s) => toDatedSet(ex.name, calDay.scheduledDate, s)),
    );

    entries.push({
      dayId: day.id,
      customWorkoutId: null,
      date: calDay.scheduledDate,
      title: day.displayId,
      durationMs: durationBetween(earliestUpdatedAt(rawSets), calDay.endedAt),
      volumeLoad: datedSets.reduce((sum, s) => sum + (singleSetVolume(s) ?? 0), 0),
      prCount: countPRs(allDatedSets, calDay.scheduledDate, datedSets),
      templateName: null,
    });
  }

  for (const workout of customWorkouts) {
    if (workout.status !== "completed") continue;

    const workoutExercises = customExercises.filter((ex) => ex.customWorkoutId === workout.id);
    const rawSets = workoutExercises.flatMap((ex) => performedByExerciseId.get(ex.id) ?? []).filter(countsForRollup);
    if (rawSets.length === 0) continue;

    const datedSets = workoutExercises.flatMap((ex) =>
      (performedByExerciseId.get(ex.id) ?? []).filter(countsForRollup).map((s) => toDatedSet(ex.name, workout.date, s)),
    );

    entries.push({
      dayId: null,
      customWorkoutId: workout.id,
      date: workout.date,
      title: workout.title,
      durationMs: durationBetween(workout.createdAt, workout.endedAt),
      volumeLoad: datedSets.reduce((sum, s) => sum + (singleSetVolume(s) ?? 0), 0),
      prCount: countPRs(allDatedSets, workout.date, datedSets),
      templateName: workout.templateName ?? null,
    });
  }

  return entries.sort((a, b) => b.date.localeCompare(a.date));
}
