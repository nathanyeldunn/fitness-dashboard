import { db } from "./database";
import type { PerformedSetRecord, PerformedSetRole } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** Creates or updates the record for this exercise's set — never duplicates. */
export async function upsertPerformedSet(
  exerciseId: string,
  setNumber: number,
  fields: {
    weight?: string | null;
    reps?: string | null;
    rpe?: string | null;
    setRole?: PerformedSetRole;
    completed?: boolean;
  },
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
      rpe: fields.rpe ?? null,
      setRole: fields.setRole ?? "working",
      completed: fields.completed ?? false,
      updatedAt: new Date().toISOString(),
    };
    await db.performedSets.add(record);
  }
}

export async function deletePerformedSet(exerciseId: string, setNumber: number): Promise<void> {
  const existing = await db.performedSets.where("[exerciseId+setNumber]").equals([exerciseId, setNumber]).first();
  if (existing) await db.performedSets.delete(existing.id);
}
