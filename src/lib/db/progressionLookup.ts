import { db } from "./database";
import { getDatedExercises } from "./exerciseHistory";
import { getMethodOverride, getProgressionIncrement } from "./progressionSettings";
import {
  defaultMethodFor,
  suggestNext,
  toHistorySession,
  type HistorySession,
  type Prescription,
  type ProgressionMethod,
  type Suggestion,
} from "../progression";

/**
 * Past sessions of an exercise, newest first. Matching is by exact trimmed,
 * case-insensitive name (same identity rule as "last time you did this").
 * Rows with the same name on the same date are pooled into one session, so a
 * top set and its back-off sets logged as separate rows read as one session.
 * Warm-ups, un-ticked and empty sets are dropped; sessions left with no usable
 * set are skipped, so the result is the last *completed* sessions.
 */
export async function getRecentSessions(
  exerciseName: string,
  beforeDate: string,
  limit: number,
): Promise<HistorySession[]> {
  const normalized = exerciseName.trim().toLowerCase();
  if (!normalized) return [];

  const matches = (await getDatedExercises()).filter(
    (d) => d.name.trim().toLowerCase() === normalized && d.date < beforeDate,
  );
  if (matches.length === 0) return [];

  const dateById = new Map(matches.map((m) => [m.exerciseId, m.date]));
  const performed = await db.performedSets.where("exerciseId").anyOf([...dateById.keys()]).toArray();

  const byDate = new Map<string, typeof performed>();
  for (const s of performed) {
    const date = dateById.get(s.exerciseId);
    if (!date) continue;
    byDate.set(date, [...(byDate.get(date) ?? []), s]);
  }

  const sessions: HistorySession[] = [];
  for (const date of [...byDate.keys()].sort().reverse()) {
    // Pool same-day rows in exercise order, then set order within each row.
    const rows = byDate.get(date)!;
    const exerciseOrder = new Map(matches.filter((m) => m.date === date).map((m, i) => [m.exerciseId, i]));
    rows.sort(
      (a, b) => (exerciseOrder.get(a.exerciseId) ?? 0) - (exerciseOrder.get(b.exerciseId) ?? 0) || a.setNumber - b.setNumber,
    );
    // toHistorySession sorts by setNumber, so renumber to keep the pooled order.
    const session = toHistorySession(
      date,
      rows.map((r, i) => ({ ...r, setNumber: i + 1 })),
    );
    if (session) sessions.push(session);
    if (sessions.length >= limit) break;
  }
  return sessions;
}

export interface ExerciseProgression {
  suggestion: Suggestion;
  /** The method actually used. */
  method: ProgressionMethod;
  /** The user's explicit choice, or null when running on the default. */
  override: ProgressionMethod | null;
  defaultMethod: ProgressionMethod;
  increment: number;
}

/** Suggestion for the next time this exercise is done, looking only at sessions before `beforeDate`. */
export async function getProgression(
  exerciseName: string,
  beforeDate: string,
  prescription: Prescription,
  methodOverride?: ProgressionMethod | null,
): Promise<ExerciseProgression> {
  const [stored, increment, history] = await Promise.all([
    getMethodOverride(exerciseName),
    getProgressionIncrement(),
    getRecentSessions(exerciseName, beforeDate, 3),
  ]);
  const override = methodOverride === undefined ? stored : methodOverride;
  const defaultMethod = defaultMethodFor(exerciseName, prescription.repsText);
  const method = override ?? defaultMethod;
  return { suggestion: suggestNext({ method, history, prescription, increment }), method, override, defaultMethod, increment };
}

/** Same as getProgression for a plan exercise: "before" is its day's calendar date. Null when the day isn't on the calendar. */
export async function getProgressionForPlanExercise(
  exercise: { name: string; dayId: string; reps: string | null; rpe: string | null; load: string | null },
  methodOverride?: ProgressionMethod | null,
): Promise<ExerciseProgression | null> {
  const calDay = await db.calendarDays.where("dayId").equals(exercise.dayId).first();
  if (!calDay) return null;
  return getProgression(
    exercise.name,
    calDay.scheduledDate,
    { repsText: exercise.reps, rpeText: exercise.rpe, loadText: exercise.load },
    methodOverride,
  );
}
