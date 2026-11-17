import { db } from "./database";
import { DEFAULT_INCREMENT_LBS, type ProgressionMethod } from "../progression";

const GLOBAL_ID = "global";

function exerciseId(exerciseName: string): string {
  return `exercise:${exerciseName.trim().toLowerCase()}`;
}

export async function getProgressionIncrement(): Promise<number> {
  const rec = await db.progressionSettings.get(GLOBAL_ID);
  return rec?.increment && rec.increment > 0 ? rec.increment : DEFAULT_INCREMENT_LBS;
}

export async function setProgressionIncrement(increment: number): Promise<void> {
  if (!(increment > 0)) return;
  await db.progressionSettings.put({ id: GLOBAL_ID, method: null, increment });
}

/** The user's explicit choice for this exercise, or null when they haven't made one. */
export async function getMethodOverride(exerciseName: string): Promise<ProgressionMethod | null> {
  if (!exerciseName.trim()) return null;
  return (await db.progressionSettings.get(exerciseId(exerciseName)))?.method ?? null;
}

/** null clears the choice, falling back to the default heuristic. */
export async function setMethodOverride(exerciseName: string, method: ProgressionMethod | null): Promise<void> {
  if (!exerciseName.trim()) return;
  const id = exerciseId(exerciseName);
  if (method === null) await db.progressionSettings.delete(id);
  else await db.progressionSettings.put({ id, method, increment: null });
}
