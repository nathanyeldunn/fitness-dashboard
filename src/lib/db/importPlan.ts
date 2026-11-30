import { db } from "./database";
import type { DayRecord, ExerciseRecord, PlanRecord, WeekRecord } from "./schema";
import type { SheetProposal, WorkbookProposal } from "../parser/types";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

/**
 * Writes exactly what the user confirmed to IndexedDB. Only days/weeks marked
 * `included` are written; nothing here runs during parsing or review.
 */
export async function importSheet(workbook: WorkbookProposal, sheet: SheetProposal, planName: string): Promise<string> {
  const planId = makeId("plan");
  const plan: PlanRecord = {
    id: planId,
    name: planName,
    sourceFileName: workbook.fileName,
    sourceSheetName: sheet.sheetName,
    importedAt: new Date().toISOString(),
  };

  const weekRecords: WeekRecord[] = [];
  const dayRecords: DayRecord[] = [];
  const exerciseRecords: ExerciseRecord[] = [];

  let weekOrder = 0;
  for (const week of sheet.weeks) {
    const includedDays = week.days.filter((d) => d.included);
    if (includedDays.length === 0) continue;

    const weekId = makeId("week");
    weekRecords.push({ id: weekId, planId, order: weekOrder, label: week.label, description: week.description });

    let dayOrder = 0;
    for (const day of includedDays) {
      const dayId = makeId("day");
      dayRecords.push({
        id: dayId,
        planId,
        weekId,
        order: dayOrder,
        label: day.label,
        kind: day.kind,
        displayId: `${planName} / ${week.label} / ${day.label}`,
      });

      day.exercises.forEach((ex, exOrder) => {
        exerciseRecords.push({
          id: makeId("exercise"),
          dayId,
          order: exOrder,
          name: ex.exercise,
          variation: null,
          warmupSets: ex.warmupSets,
          workingSets: ex.workingSets,
          reps: ex.reps,
          load: ex.load,
          percent1RM: ex.percent1RM,
          rpe: ex.rpe,
          rest: ex.rest,
          notes: ex.notes,
          isOneRepMaxTest: ex.isOneRepMaxTest,
          canonicalLiftOverride: null,
          setType: "weightReps",
        });
      });

      dayOrder += 1;
    }
    weekOrder += 1;
  }

  await db.transaction("rw", db.plans, db.weeks, db.days, db.exercises, async () => {
    await db.plans.add(plan);
    await db.weeks.bulkAdd(weekRecords);
    await db.days.bulkAdd(dayRecords);
    await db.exercises.bulkAdd(exerciseRecords);
  });

  return planId;
}

/**
 * Deletes an imported plan and everything structurally tied to it: weeks,
 * days, exercises, logged performed sets, its fixed starting maxes, and any
 * calendar placements. Training-max history is left alone — those values
 * (manual or Epley-derived) stand on their own and stay useful for seeding
 * future plans even after this one's gone.
 */
export async function deletePlan(planId: string): Promise<void> {
  const weeks = await db.weeks.where("planId").equals(planId).toArray();
  const days = await db.days.where("planId").equals(planId).toArray();
  const dayIds = days.map((d) => d.id);
  const exercises = dayIds.length > 0 ? await db.exercises.where("dayId").anyOf(dayIds).toArray() : [];
  const exerciseIds = exercises.map((e) => e.id);
  const performedSets = exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
  const startingMaxes = await db.planStartingMaxes.where("planId").equals(planId).toArray();
  const schedules = await db.planSchedules.where("planId").equals(planId).toArray();
  const scheduleIds = schedules.map((s) => s.id);
  const calendarDays =
    scheduleIds.length > 0 ? await db.calendarDays.where("planScheduleId").anyOf(scheduleIds).toArray() : [];

  await db.transaction(
    "rw",
    [db.plans, db.weeks, db.days, db.exercises, db.performedSets, db.planStartingMaxes, db.planSchedules, db.calendarDays, db.customPlans],
    async () => {
      await db.customPlans.where("planId").equals(planId).delete();
      await db.calendarDays.bulkDelete(calendarDays.map((c) => c.id));
      // Entries kept by an earlier "Remove from queue" no longer belong to a schedule.
      await db.calendarDays.where("dayId").anyOf(dayIds).delete();
      await db.planSchedules.bulkDelete(scheduleIds);
      await db.performedSets.bulkDelete(performedSets.map((p) => p.id));
      await db.exercises.bulkDelete(exerciseIds);
      await db.days.bulkDelete(dayIds);
      await db.weeks.bulkDelete(weeks.map((w) => w.id));
      await db.planStartingMaxes.bulkDelete(startingMaxes.map((s) => s.id));
      await db.plans.delete(planId);
    },
  );
}
