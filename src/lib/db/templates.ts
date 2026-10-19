import { db } from "./database";
import { detectCanonicalLift } from "../lifts";
import type {
  CanonicalLift,
  CustomExerciseRecord,
  CustomWorkoutRecord,
  TemplateExerciseRecord,
  WorkoutTemplateRecord,
} from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/** The fields a template exercise and a custom/plan exercise have in common. */
export type Prescription = Omit<TemplateExerciseRecord, "id" | "templateId" | "order">;

export interface SaveTemplateSource {
  /** Exactly one of these is set. */
  dayId?: string | null;
  customWorkoutId?: string | null;
}

export async function prescriptionsFromSource(source: SaveTemplateSource, keepOneRepMaxFlag: boolean): Promise<Prescription[]> {
  const out: Prescription[] = [];
  if (source.dayId) {
    const exercises = await db.exercises.where("dayId").equals(source.dayId).sortBy("order");
    for (const ex of exercises) {
      // Resolve the lift now so the template never depends on name detection later.
      const canonicalLift: CanonicalLift | null =
        ex.canonicalLiftOverride === "none" ? null : (ex.canonicalLiftOverride ?? detectCanonicalLift(ex.name));
      out.push({
        name: ex.name,
        variation: ex.variation,
        setType: ex.setType ?? "weightReps",
        isOneRepMaxTest: keepOneRepMaxFlag && ex.isOneRepMaxTest,
        canonicalLift,
        notes: ex.notes,
        warmupSets: ex.warmupSets,
        workingSets: ex.workingSets,
        reps: ex.reps,
        load: ex.load,
        percent1RM: ex.percent1RM,
        rpe: ex.rpe,
        rest: ex.rest,
      });
    }
  } else if (source.customWorkoutId) {
    const exercises = await db.customExercises.where("customWorkoutId").equals(source.customWorkoutId).sortBy("order");
    for (const ex of exercises) {
      out.push({
        name: ex.name,
        variation: ex.variation,
        setType: ex.setType,
        isOneRepMaxTest: keepOneRepMaxFlag && ex.isOneRepMaxTest,
        canonicalLift: ex.canonicalLift,
        notes: ex.notes,
        warmupSets: ex.warmupSets,
        workingSets: ex.workingSets,
        reps: ex.reps,
        load: ex.load,
        percent1RM: ex.percent1RM,
        rpe: ex.rpe,
        rest: ex.rest,
      });
    }
  }
  return out;
}

/** True if any exercise in the source is flagged as a 1RM test — decides whether the save sheet offers the "keep 1RM flag" toggle. */
export async function sourceHasOneRepMaxTest(source: SaveTemplateSource): Promise<boolean> {
  const list = await prescriptionsFromSource(source, true);
  return list.some((p) => p.isOneRepMaxTest);
}

/** Saves an independent, structure-only copy of a plan day or from-scratch workout. No logged sets are copied. */
export async function saveTemplate(source: SaveTemplateSource, name: string, keepOneRepMaxFlag: boolean): Promise<string> {
  const prescriptions = await prescriptionsFromSource(source, keepOneRepMaxFlag);
  const now = new Date().toISOString();
  const template: WorkoutTemplateRecord = { id: makeId("tpl"), name: name.trim() || "Untitled template", createdAt: now, updatedAt: now };
  await db.transaction("rw", [db.workoutTemplates, db.templateExercises], async () => {
    await db.workoutTemplates.add(template);
    await db.templateExercises.bulkAdd(
      prescriptions.map((p, i) => ({ ...p, id: makeId("tex"), templateId: template.id, order: i })),
    );
  });
  return template.id;
}

export interface TemplateListItem extends WorkoutTemplateRecord {
  exerciseCount: number;
}

/** Newest first. */
export async function getTemplates(): Promise<TemplateListItem[]> {
  const [templates, exercises] = await Promise.all([db.workoutTemplates.toArray(), db.templateExercises.toArray()]);
  const counts = new Map<string, number>();
  for (const e of exercises) counts.set(e.templateId, (counts.get(e.templateId) ?? 0) + 1);
  return templates
    .map((t) => ({ ...t, exerciseCount: counts.get(t.id) ?? 0 }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getTemplateExercises(templateId: string): Promise<TemplateExerciseRecord[]> {
  return db.templateExercises.where("templateId").equals(templateId).sortBy("order");
}

export async function renameTemplate(id: string, name: string): Promise<void> {
  await db.workoutTemplates.update(id, { name: name.trim() || "Untitled template", updatedAt: new Date().toISOString() });
}

/** Deletes the template only — workouts already created from it are snapshots and stay as they are. */
export async function deleteTemplate(id: string): Promise<void> {
  await db.transaction("rw", [db.workoutTemplates, db.templateExercises], async () => {
    await db.templateExercises.where("templateId").equals(id).delete();
    await db.workoutTemplates.delete(id);
  });
}

type TemplateExercisePatch = Partial<Omit<TemplateExerciseRecord, "id" | "templateId" | "order">>;

export async function updateTemplateExercise(id: string, patch: TemplateExercisePatch): Promise<void> {
  const ex = await db.templateExercises.get(id);
  await db.templateExercises.update(id, patch);
  if (ex) await db.workoutTemplates.update(ex.templateId, { updatedAt: new Date().toISOString() });
}

export async function addTemplateExercise(templateId: string): Promise<TemplateExerciseRecord> {
  const existing = await getTemplateExercises(templateId);
  const record: TemplateExerciseRecord = {
    id: makeId("tex"),
    templateId,
    order: existing.reduce((max, e) => Math.max(max, e.order + 1), 0),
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
  await db.templateExercises.add(record);
  await db.workoutTemplates.update(templateId, { updatedAt: new Date().toISOString() });
  return record;
}

export async function deleteTemplateExercise(id: string): Promise<void> {
  await db.templateExercises.delete(id);
}

export interface DateConflicts {
  /** A from-scratch/template workout already sits on this date. */
  existingWorkout: CustomWorkoutRecord | null;
  existingWorkoutHasContent: boolean;
  existingWorkoutCompleted: boolean;
  /** A training day from an imported plan is scheduled and not yet completed. */
  pendingPlanDayId: string | null;
}

export async function getDateConflicts(date: string): Promise<DateConflicts> {
  const existing = (await db.customWorkouts.where("date").equals(date).first()) ?? null;
  let hasContent = false;
  if (existing) {
    const exCount = await db.customExercises.where("customWorkoutId").equals(existing.id).count();
    hasContent = exCount > 0;
  }
  const calDays = await db.calendarDays.where("scheduledDate").equals(date).toArray();
  let pendingPlanDayId: string | null = null;
  for (const cd of calDays) {
    if (cd.status === "completed" || cd.status === "skipped" || !cd.manuallyMoved) continue;
    const d = await db.days.get(cd.dayId);
    if (d?.kind === "training") {
      pendingPlanDayId = d.id;
      break;
    }
  }
  return {
    existingWorkout: existing,
    existingWorkoutHasContent: hasContent,
    existingWorkoutCompleted: existing?.status === "completed",
    pendingPlanDayId,
  };
}

/**
 * Creates a workout on `date` from the template, as a copy. Replaces any
 * unfinished workout already on that date (the caller confirms that first);
 * refuses a date that already has a completed one. `keepPlanDay` = true means
 * finishing this workout won't also complete the date's scheduled plan day.
 */
export async function createWorkoutFromTemplate(
  templateId: string,
  date: string,
  options: { keepPlanDay: boolean; startNow: boolean },
): Promise<string> {
  const template = await db.workoutTemplates.get(templateId);
  if (!template) throw new Error("Template not found");
  const exercises = await getTemplateExercises(templateId);

  const existing = await db.customWorkouts.where("date").equals(date).first();
  if (existing?.status === "completed") throw new Error("That date already has a completed workout.");

  const workout: CustomWorkoutRecord = {
    id: makeId("cwk"),
    date,
    title: template.name,
    status: "in_progress",
    createdAt: new Date().toISOString(),
    templateId: template.id,
    templateName: template.name,
    fromTemplateUnopened: !options.startNow,
    keepPlanDay: options.keepPlanDay,
  };
  const copies: CustomExerciseRecord[] = exercises.map((e, i) => ({
    id: makeId("cex"),
    customWorkoutId: workout.id,
    order: i,
    name: e.name,
    variation: e.variation,
    setType: e.setType,
    isOneRepMaxTest: e.isOneRepMaxTest,
    canonicalLift: e.canonicalLift,
    notes: e.notes,
    warmupSets: e.warmupSets,
    workingSets: e.workingSets,
    reps: e.reps,
    load: e.load,
    percent1RM: e.percent1RM,
    rpe: e.rpe,
    rest: e.rest,
  }));

  await db.transaction("rw", [db.customWorkouts, db.customExercises, db.performedSets], async () => {
    if (existing) {
      const oldEx = await db.customExercises.where("customWorkoutId").equals(existing.id).toArray();
      const oldIds = oldEx.map((e) => e.id);
      if (oldIds.length > 0) await db.performedSets.where("exerciseId").anyOf(oldIds).delete();
      await db.customExercises.bulkDelete(oldIds);
      await db.customWorkouts.delete(existing.id);
    }
    await db.customWorkouts.add(workout);
    await db.customExercises.bulkAdd(copies);
  });
  return workout.id;
}
