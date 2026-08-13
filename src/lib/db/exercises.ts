import { db } from "./database";
import type { CanonicalLift } from "../lifts";

export async function setExerciseOneRepMaxTest(exerciseId: string, isOneRepMaxTest: boolean): Promise<void> {
  await db.exercises.update(exerciseId, { isOneRepMaxTest });
}

/** null = fall back to name-based auto-detection, "none" = explicitly no lift. */
export async function setExerciseCanonicalLift(exerciseId: string, lift: CanonicalLift | "none" | null): Promise<void> {
  await db.exercises.update(exerciseId, { canonicalLiftOverride: lift });
}
