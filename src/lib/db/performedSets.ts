import { db } from "./database";
import { markDayCompletedByDayId } from "./calendar";
import type { PerformedSetRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** Creates or updates the record for this exercise's set — never duplicates. */
export async function upsertPerformedSet(
  exerciseId: string,
  setNumber: number,
  fields: { weight?: string | null; reps?: string | null },
): Promise<void> {
  const existing = await db.performedSets.where("[exerciseId+setNumber]").equals([exerciseId, setNumber]).first();

  if (existing) {
    await db.performedSets.update(existing.id, { ...fields, updatedAt: new Date().toISOString() });
  } else {
    const record: PerformedSetRecord = {
      id: makeId("perf"),
      exerciseId,
      setNumber,
      weight: fields.weight ?? null,
      reps: fields.reps ?? null,
      updatedAt: new Date().toISOString(),
    };
    await db.performedSets.add(record);
  }

  const exercise = await db.exercises.get(exerciseId);
  if (exercise) await markDayCompletedByDayId(exercise.dayId);
}

export async function deletePerformedSet(exerciseId: string, setNumber: number): Promise<void> {
  const existing = await db.performedSets.where("[exerciseId+setNumber]").equals([exerciseId, setNumber]).first();
  if (existing) await db.performedSets.delete(existing.id);
}
