import { db } from "./database";
import type { CanonicalLift } from "../lifts";
import type { ExerciseSetType } from "./schema";

export async function setExerciseOneRepMaxTest(exerciseId: string, isOneRepMaxTest: boolean): Promise<void> {
  await db.exercises.update(exerciseId, { isOneRepMaxTest });
}

/** Renames the exercise title — also changes which sessions it groups with for Progressive Overload / "last time you did this". */
export async function setExerciseName(exerciseId: string, name: string): Promise<void> {
  await db.exercises.update(exerciseId, { name });
}

/** Free-text, user-entered only — never inferred. Purely cosmetic, not used for any matching. */
export async function setExerciseVariation(exerciseId: string, variation: string | null): Promise<void> {
  await db.exercises.update(exerciseId, { variation });
}

export async function setExerciseSetType(exerciseId: string, setType: ExerciseSetType): Promise<void> {
  await db.exercises.update(exerciseId, { setType });
}

/** null = fall back to name-based auto-detection, "none" = explicitly no lift. */
export async function setExerciseCanonicalLift(exerciseId: string, lift: CanonicalLift | "none" | null): Promise<void> {
  await db.exercises.update(exerciseId, { canonicalLiftOverride: lift });
}
