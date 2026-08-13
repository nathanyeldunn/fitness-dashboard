import { db } from "./database";
import type { CanonicalLift } from "../lifts";
import type { ExerciseSetType } from "./schema";

export async function setExerciseOneRepMaxTest(exerciseId: string, isOneRepMaxTest: boolean): Promise<void> {
  await db.exercises.update(exerciseId, { isOneRepMaxTest });
}

export async function setExerciseSetType(exerciseId: string, setType: ExerciseSetType): Promise<void> {
  await db.exercises.update(exerciseId, { setType });
}

/** null = fall back to name-based auto-detection, "none" = explicitly no lift. */
export async function setExerciseCanonicalLift(exerciseId: string, lift: CanonicalLift | "none" | null): Promise<void> {
  await db.exercises.update(exerciseId, { canonicalLiftOverride: lift });
}
