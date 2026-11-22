import { db } from "./database";
import { detectCanonicalLift } from "../lifts";
import type { CanonicalLift, ExerciseRecord, CustomExerciseRecord, PlanStartingMaxRecord, TrainingMaxRecord } from "./schema";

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
  /** ISO timestamp override, used to back-date a test marked after the fact. Defaults to now. */
  createdAt?: string;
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
    createdAt: refs.createdAt ?? new Date().toISOString(),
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

export type OneRepMaxTestOutcome = "untested" | "newMax" | "noImprovement";

function resolveLift(ex: { canonicalLiftOverride?: CanonicalLift | "none" | null; canonicalLift?: CanonicalLift | null; name: string }): CanonicalLift | null {
  if (ex.canonicalLiftOverride !== undefined) {
    if (ex.canonicalLiftOverride === "none") return null;
    return ex.canonicalLiftOverride ?? detectCanonicalLift(ex.name);
  }
  return ex.canonicalLift ?? detectCanonicalLift(ex.name);
}

/** Latest logged value for `lift` strictly before `beforeISO`, or null if none. */
function bestBefore(sorted: TrainingMaxRecord[], lift: CanonicalLift, beforeISO: string): number | null {
  let best: number | null = null;
  for (const r of sorted) {
    if (r.lift !== lift || r.createdAt >= beforeISO) continue;
    if (best === null || r.value > best) best = r.value;
  }
  return best;
}

/** This exercise's outcome: untested if nothing's been logged for it yet, otherwise whether its logged value beat the best value for that lift recorded strictly before it (a first-ever test always counts as achieving the max — there's nothing yet to beat). */
function outcomeForExercise(
  ex: { id: string } & Parameters<typeof resolveLift>[0],
  recordsByExerciseId: Map<string, TrainingMaxRecord>,
  allSorted: TrainingMaxRecord[],
): OneRepMaxTestOutcome {
  const record = recordsByExerciseId.get(ex.id);
  if (!record) return "untested";
  const lift = resolveLift(ex);
  if (!lift) return "untested";
  const priorBest = bestBefore(allSorted, lift, record.createdAt);
  return priorBest === null || record.value > priorBest ? "newMax" : "noImprovement";
}

/** Worst-first: a day with any failed-to-improve test reads as "noImprovement" even if another lift tested the same day improved. */
function combineOutcomes(outcomes: OneRepMaxTestOutcome[]): OneRepMaxTestOutcome {
  if (outcomes.includes("noImprovement")) return "noImprovement";
  if (outcomes.includes("newMax")) return "newMax";
  return "untested";
}

/**
 * For every 1RM-test-flagged day (plan day or from-scratch workout) among the
 * given ids, whether its test has actually been logged yet and whether it set
 * a new max — powers the calendar grid's outcome coloring (orange outline for
 * a new max, red fill when a logged test didn't improve, per the day view's
 * existing ✓/✗ language). Matches a logged TrainingMaxRecord back to the
 * exercise that produced it via sourceExerciseId, same as the "Update
 * training max" button in ExerciseLogCard/CustomExerciseCard.
 */
export async function getOneRepMaxTestOutcomes(
  dayIds: string[],
  customWorkoutIds: string[],
): Promise<{ byDayId: Map<string, OneRepMaxTestOutcome>; byCustomWorkoutId: Map<string, OneRepMaxTestOutcome> }> {
  const byDayId = new Map<string, OneRepMaxTestOutcome>();
  const byCustomWorkoutId = new Map<string, OneRepMaxTestOutcome>();

  const [planExercises, customExercises, allTrainingMaxes] = await Promise.all([
    dayIds.length > 0 ? db.exercises.where("dayId").anyOf(dayIds).toArray() : Promise.resolve<ExerciseRecord[]>([]),
    customWorkoutIds.length > 0
      ? db.customExercises.where("customWorkoutId").anyOf(customWorkoutIds).toArray()
      : Promise.resolve<CustomExerciseRecord[]>([]),
    db.trainingMaxes.toArray(),
  ]);

  const flaggedPlanExercises = planExercises.filter((e) => e.isOneRepMaxTest);
  const flaggedCustomExercises = customExercises.filter((e) => e.isOneRepMaxTest);
  if (flaggedPlanExercises.length === 0 && flaggedCustomExercises.length === 0) {
    return { byDayId, byCustomWorkoutId };
  }

  const allSorted = [...allTrainingMaxes].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const recordsByExerciseId = new Map<string, TrainingMaxRecord>();
  for (const r of allSorted) {
    if (r.sourceExerciseId) recordsByExerciseId.set(r.sourceExerciseId, r);
  }

  const outcomesByDayId = new Map<string, OneRepMaxTestOutcome[]>();
  for (const ex of flaggedPlanExercises) {
    const list = outcomesByDayId.get(ex.dayId) ?? [];
    list.push(outcomeForExercise(ex, recordsByExerciseId, allSorted));
    outcomesByDayId.set(ex.dayId, list);
  }
  for (const [dayId, outcomes] of outcomesByDayId) {
    byDayId.set(dayId, combineOutcomes(outcomes));
  }

  const outcomesByWorkoutId = new Map<string, OneRepMaxTestOutcome[]>();
  for (const ex of flaggedCustomExercises) {
    const list = outcomesByWorkoutId.get(ex.customWorkoutId) ?? [];
    list.push(outcomeForExercise(ex, recordsByExerciseId, allSorted));
    outcomesByWorkoutId.set(ex.customWorkoutId, list);
  }
  for (const [workoutId, outcomes] of outcomesByWorkoutId) {
    byCustomWorkoutId.set(workoutId, combineOutcomes(outcomes));
  }

  return { byDayId, byCustomWorkoutId };
}
