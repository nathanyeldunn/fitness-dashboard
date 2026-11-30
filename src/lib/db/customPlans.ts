import { db } from "./database";
import { prescriptionsFromSource } from "./templates";
import type {
  CustomPlanBlock,
  CustomPlanRecord,
  CustomPlanSlot,
  DayRecord,
  ExerciseRecord,
  PlanRecord,
  WeekRecord,
} from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export const DAYS_PER_WEEK = 7;

export function restSlot(): CustomPlanSlot {
  return { kind: "rest" };
}

export function newWeek(): CustomPlanSlot[] {
  return Array.from({ length: DAYS_PER_WEEK }, restSlot);
}

export function newBlock(name: string): CustomPlanBlock {
  return { id: makeId("blk"), name, repeat: 1, weeks: [newWeek()] };
}

/** Deep copy with fresh block id, for the "duplicate block" button. */
export function cloneBlock(block: CustomPlanBlock): CustomPlanBlock {
  return { ...structuredClone(block), id: makeId("blk"), name: `${block.name} copy` };
}

/** Snapshot a saved template into a slot — later template edits never change it. */
export async function slotFromTemplate(templateId: string, name: string): Promise<CustomPlanSlot> {
  const exercises = await db.templateExercises.where("templateId").equals(templateId).sortBy("order");
  return {
    kind: "workout",
    label: name,
    source: "template",
    exercises: exercises.map(({ id: _id, templateId: _t, order: _o, ...rest }) => rest),
  };
}

/** Snapshot an imported plan day into a slot. */
export async function slotFromImportedDay(dayId: string, label: string): Promise<CustomPlanSlot> {
  return { kind: "workout", label, source: "imported", exercises: await prescriptionsFromSource({ dayId }, true) };
}

/**
 * Snapshot a whole imported-plan week into 7 day slots, keeping rest days where
 * they fall. Fewer than 7 days pads with rest; more than 7 drops rest days
 * first, then trailing days (`truncated` reports it).
 */
export async function slotsFromImportedWeek(weekId: string): Promise<{ slots: CustomPlanSlot[]; truncated: boolean }> {
  let days = (await db.days.where("weekId").equals(weekId).sortBy("order")).filter((d) => !d.archived);
  let truncated = false;
  if (days.length > DAYS_PER_WEEK) days = days.filter((d) => d.kind === "training");
  if (days.length > DAYS_PER_WEEK) {
    days = days.slice(0, DAYS_PER_WEEK);
    truncated = true;
  }
  const slots: CustomPlanSlot[] = [];
  for (const d of days) slots.push(d.kind === "training" ? await slotFromImportedDay(d.id, d.label) : restSlot());
  while (slots.length < DAYS_PER_WEEK) slots.push(restSlot());
  return { slots, truncated };
}

export function countBlockWeeks(blocks: CustomPlanBlock[]): number {
  return blocks.reduce((sum, b) => sum + b.weeks.length * b.repeat, 0);
}

export function countTrainingDays(blocks: CustomPlanBlock[]): number {
  return blocks.reduce(
    (sum, b) => sum + b.repeat * b.weeks.reduce((w, days) => w + days.filter((d) => d.kind === "workout").length, 0),
    0,
  );
}

/** Writes the plan/week/day/exercise records for a blueprint. Caller supplies the transaction. */
function buildRecords(planId: string, planName: string, blocks: CustomPlanBlock[]) {
  const weeks: WeekRecord[] = [];
  const days: DayRecord[] = [];
  const exercises: ExerciseRecord[] = [];
  let weekNumber = 0;
  for (const block of blocks) {
    for (let r = 0; r < block.repeat; r++) {
      for (const slots of block.weeks) {
        weekNumber += 1;
        const weekId = makeId("week");
        const weekLabel = `Week ${weekNumber}`;
        weeks.push({ id: weekId, planId, order: weekNumber - 1, label: weekLabel, description: block.name });
        slots.forEach((slot, dayOrder) => {
          const dayId = makeId("day");
          const label = slot.kind === "rest" ? "Rest" : slot.label;
          days.push({
            id: dayId,
            planId,
            weekId,
            order: dayOrder,
            label,
            kind: slot.kind === "rest" ? "rest" : "training",
            displayId: `${planName} / ${weekLabel} / ${label}`,
          });
          if (slot.kind === "workout") {
            slot.exercises.forEach((ex, exOrder) => {
              exercises.push({
                id: makeId("exercise"),
                dayId,
                order: exOrder,
                name: ex.name,
                variation: ex.variation,
                warmupSets: ex.warmupSets,
                workingSets: ex.workingSets,
                reps: ex.reps,
                load: ex.load,
                percent1RM: ex.percent1RM,
                rpe: ex.rpe,
                rest: ex.rest,
                notes: ex.notes,
                isOneRepMaxTest: ex.isOneRepMaxTest,
                // Template/imported snapshots resolved their lift already; null means "not tied to a max".
                canonicalLiftOverride: ex.canonicalLift ?? "none",
                setType: ex.setType,
              });
            });
          }
        });
      }
    }
  }
  return { weeks, days, exercises };
}

export async function getCustomPlans(): Promise<CustomPlanRecord[]> {
  return (await db.customPlans.toArray()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

/** Why a custom plan can't be rebuilt right now, or null if it's editable. Rebuilding replaces day ids, so it's only safe before scheduling/logging. */
export async function getEditBlocker(planId: string): Promise<string | null> {
  const scheduled = await db.planSchedules.where("planId").equals(planId).count();
  if (scheduled > 0) return "This plan is on the calendar. Remove it from the calendar (Plans list) to edit it.";
  const days = await db.days.where("planId").equals(planId).toArray();
  const exercises = days.length ? await db.exercises.where("dayId").anyOf(days.map((d) => d.id)).toArray() : [];
  const logged = exercises.length ? await db.performedSets.where("exerciseId").anyOf(exercises.map((e) => e.id)).count() : 0;
  return logged > 0 ? "This plan has logged workouts, so it can't be rebuilt." : null;
}

/** Creates (no `existing`) or rebuilds a custom plan and its materialized plan records. Returns the blueprint id. */
export async function saveCustomPlan(name: string, blocks: CustomPlanBlock[], existing?: CustomPlanRecord): Promise<string> {
  const planName = name.trim() || "Custom plan";
  const now = new Date().toISOString();
  const planId = existing?.planId ?? makeId("plan");
  const { weeks, days, exercises } = buildRecords(planId, planName, blocks);

  await db.transaction("rw", [db.plans, db.weeks, db.days, db.exercises, db.customPlans], async () => {
    if (existing) {
      const oldDays = await db.days.where("planId").equals(planId).toArray();
      await db.exercises.where("dayId").anyOf(oldDays.map((d) => d.id)).delete();
      await db.days.where("planId").equals(planId).delete();
      await db.weeks.where("planId").equals(planId).delete();
      await db.plans.update(planId, { name: planName });
    } else {
      const plan: PlanRecord = {
        id: planId,
        name: planName,
        sourceFileName: "Custom plan",
        sourceSheetName: "",
        importedAt: now,
      };
      await db.plans.add(plan);
    }
    await db.weeks.bulkAdd(weeks);
    await db.days.bulkAdd(days);
    await db.exercises.bulkAdd(exercises);
    const record: CustomPlanRecord = {
      id: existing?.id ?? makeId("cplan"),
      planId,
      name: planName,
      blocks,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await db.customPlans.put(record);
  });
  return planId;
}
