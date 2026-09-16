import { db } from "./database";
import type { CanonicalLift, CustomExerciseRecord, CustomWorkoutRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function getCustomWorkoutByDate(dateISO: string): Promise<CustomWorkoutRecord | undefined> {
  return db.customWorkouts.where("date").equals(dateISO).first();
}

/** In-flight creates keyed by date, so a double-invoked effect shares one write. */
const creating = new Map<string, Promise<CustomWorkoutRecord>>();

/**
 * Returns the date's hand-built workout, creating an empty one on first call.
 * The date index is unique, so a concurrent create (e.g. React StrictMode's
 * double-invoked effect) loses the race with a ConstraintError — caught here
 * and resolved by re-reading the row the winner wrote.
 */
export async function getOrCreateCustomWorkout(dateISO: string): Promise<CustomWorkoutRecord> {
  const existing = await getCustomWorkoutByDate(dateISO);
  if (existing) return existing;

  const pending = creating.get(dateISO);
  if (pending) return pending;

  const p = (async () => {
    const record: CustomWorkoutRecord = {
      id: makeId("cwk"),
      date: dateISO,
      title: "From-scratch workout",
      status: "in_progress",
      createdAt: new Date().toISOString(),
    };
    try {
      // Explicit transaction so the rejection lands on a promise we hold (a bare
      // table.add aborts its implicit transaction, whose promise goes unhandled).
      await db.transaction("rw", db.customWorkouts, async () => {
        const raced = await db.customWorkouts.where("date").equals(dateISO).first();
        if (!raced) await db.customWorkouts.add(record);
      });
      return (await getCustomWorkoutByDate(dateISO)) ?? record;
    } catch (err) {
      // Cross-tab / genuine race on the unique date index: reuse the winner's row.
      const raced = await getCustomWorkoutByDate(dateISO);
      if (raced) return raced;
      throw err;
    }
  })();
  creating.set(dateISO, p);
  try {
    return await p;
  } finally {
    creating.delete(dateISO);
  }
}

export async function updateCustomWorkoutTitle(id: string, title: string): Promise<void> {
  await db.customWorkouts.update(id, { title });
}

/** Stamps `endedAt` alongside a transition to "completed" (same "Finish tap" signal as markDayCompletedByDayId); clears it if toggled back to "in_progress" so a later re-finish's timestamp isn't stale. */
export async function setCustomWorkoutStatus(id: string, status: CustomWorkoutRecord["status"]): Promise<void> {
  await db.customWorkouts.update(id, { status, endedAt: status === "completed" ? new Date().toISOString() : null });
}

/** Every hand-built workout with a scheduledDate inside [startISO, endISO]. */
export async function getCustomWorkoutsInRange(startISO: string, endISO: string): Promise<CustomWorkoutRecord[]> {
  return db.customWorkouts.where("date").between(startISO, endISO, true, true).toArray();
}

/** Deletes the workout, its exercises, and every performed set logged against them. */
export async function deleteCustomWorkout(id: string): Promise<void> {
  const exercises = await db.customExercises.where("customWorkoutId").equals(id).toArray();
  const exerciseIds = exercises.map((e) => e.id);
  const performed =
    exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
  await db.transaction("rw", [db.customWorkouts, db.customExercises, db.performedSets], async () => {
    await db.performedSets.bulkDelete(performed.map((p) => p.id));
    await db.customExercises.bulkDelete(exerciseIds);
    await db.customWorkouts.delete(id);
  });
}

export async function getCustomExercises(customWorkoutId: string): Promise<CustomExerciseRecord[]> {
  return db.customExercises.where("customWorkoutId").equals(customWorkoutId).sortBy("order");
}

export async function addCustomExercise(customWorkoutId: string): Promise<CustomExerciseRecord> {
  const existing = await db.customExercises.where("customWorkoutId").equals(customWorkoutId).toArray();
  const nextOrder = existing.reduce((max, e) => Math.max(max, e.order + 1), 0);
  const record: CustomExerciseRecord = {
    id: makeId("cex"),
    customWorkoutId,
    order: nextOrder,
    name: "",
    variation: null,
    setType: "weightReps",
    isOneRepMaxTest: false,
    canonicalLift: null,
    notes: null,
    warmupSets: null,
    workingSets: null,
    reps: null,
    load: null,
    percent1RM: null,
    rpe: null,
    rest: null,
  };
  await db.customExercises.add(record);
  return record;
}

type CustomExercisePatch = Partial<
  Pick<
    CustomExerciseRecord,
    | "name"
    | "variation"
    | "setType"
    | "isOneRepMaxTest"
    | "canonicalLift"
    | "notes"
    | "warmupSets"
    | "workingSets"
    | "reps"
    | "load"
    | "percent1RM"
    | "rpe"
    | "rest"
  >
>;

export async function updateCustomExercise(id: string, patch: CustomExercisePatch): Promise<void> {
  await db.customExercises.update(id, patch);
}

export async function setCustomExerciseCanonicalLift(id: string, lift: CanonicalLift | null): Promise<void> {
  await db.customExercises.update(id, { canonicalLift: lift });
}

/** Deletes one exercise and its logged performed sets. */
export async function deleteCustomExercise(id: string): Promise<void> {
  const performed = await db.performedSets.where("exerciseId").equals(id).toArray();
  await db.transaction("rw", [db.customExercises, db.performedSets], async () => {
    await db.performedSets.bulkDelete(performed.map((p) => p.id));
    await db.customExercises.delete(id);
  });
}

/**
 * Of the given CustomWorkoutRecord ids, which ones have at least one exercise
 * marked as a 1RM test — same derivation as `getOneRepMaxTestDayIds` but for
 * from-scratch workouts, whose exercises live in `customExercises` instead.
 */
export async function getOneRepMaxTestWorkoutIds(customWorkoutIds: string[]): Promise<Set<string>> {
  if (customWorkoutIds.length === 0) return new Set();
  const exercises = await db.customExercises.where("customWorkoutId").anyOf(customWorkoutIds).toArray();
  return new Set(exercises.filter((e) => e.isOneRepMaxTest).map((e) => e.customWorkoutId));
}
