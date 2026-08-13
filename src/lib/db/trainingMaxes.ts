import { db } from "./database";
import type { CanonicalLift, PlanStartingMaxRecord, TrainingMaxRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** Most recent training-max value logged for this lift, from any source or plan — used to prefill a new plan's starting maxes. */
export async function getLatestTrainingMax(lift: CanonicalLift): Promise<TrainingMaxRecord | undefined> {
  const rows = await db.trainingMaxes.where("lift").equals(lift).sortBy("createdAt");
  return rows[rows.length - 1];
}

/** Full history for one lift, oldest first — used by the Data Dashboard, which doesn't care whether a given value came from a plan's Epley test day or an independent test since both write to this same table. */
export async function getTrainingMaxHistory(lift: CanonicalLift): Promise<TrainingMaxRecord[]> {
  return db.trainingMaxes.where("lift").equals(lift).sortBy("createdAt");
}

interface TrainingMaxSource {
  planId?: string;
  dayId?: string;
  exerciseId?: string;
}

/** Appends to the training-max history log. Does not affect any plan's fixed starting maxes. */
export async function logTrainingMax(
  lift: CanonicalLift,
  value: number,
  source: "manual" | "epley",
  refs: TrainingMaxSource = {},
): Promise<TrainingMaxRecord> {
  const record: TrainingMaxRecord = {
    id: makeId("tm"),
    lift,
    value,
    source,
    sourcePlanId: refs.planId ?? null,
    sourceDayId: refs.dayId ?? null,
    sourceExerciseId: refs.exerciseId ?? null,
    createdAt: new Date().toISOString(),
  };
  await db.trainingMaxes.add(record);
  return record;
}

export async function getPlanStartingMaxes(planId: string): Promise<PlanStartingMaxRecord[]> {
  return db.planStartingMaxes.where("planId").equals(planId).toArray();
}

export async function getPlanStartingMax(
  planId: string,
  lift: CanonicalLift,
): Promise<PlanStartingMaxRecord | undefined> {
  return db.planStartingMaxes.where("[planId+lift]").equals([planId, lift]).first();
}

/** Sets (or corrects) this plan's fixed starting max for a lift, and logs it to history as a manual entry. */
export async function setPlanStartingMax(planId: string, lift: CanonicalLift, value: number): Promise<void> {
  const existing = await getPlanStartingMax(planId, lift);
  if (existing) {
    await db.planStartingMaxes.update(existing.id, { value });
  } else {
    const record: PlanStartingMaxRecord = {
      id: makeId("psm"),
      planId,
      lift,
      value,
      createdAt: new Date().toISOString(),
    };
    await db.planStartingMaxes.add(record);
  }
  await logTrainingMax(lift, value, "manual", { planId });
}
