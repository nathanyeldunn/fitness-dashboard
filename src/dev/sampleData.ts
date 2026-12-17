/**
 * Fake data for previewing the redesign. Dev server only (main.tsx loads it behind
 * import.meta.env.DEV and ?sample), so it is not part of the built app. Does nothing
 * over existing data: logs are seeded only into an empty database, the plan only
 * when there is no plan.
 */
import { schedulePlan } from "../lib/db/calendar";
import { db } from "../lib/db/database";
import { createRecipe } from "../lib/db/nutrition";
import type { ExerciseRecord } from "../lib/db/schema";

export async function loadSampleData(): Promise<void> {
  await seedLogs();
  await seedPlan();
  if ((await db.recipes.count()) === 0) {
    await createRecipe({ name: "Sample oats", proteinPerServing: 30, caloriesPerServing: 420, carbsPerServing: 50, fatPerServing: 10 });
  }
}

async function seedPlan(): Promise<void> {
  if ((await db.plans.count()) > 0) return;
  await db.plans.add({ id: "sample-plan", name: "Sample Plan", sourceFileName: "", sourceSheetName: "", importedAt: new Date().toISOString() });
  await db.weeks.add({ id: "sample-week", planId: "sample-plan", order: 0, label: "Week 1", description: null });
  await db.days.add({ id: "sample-day", planId: "sample-plan", weekId: "sample-week", order: 0, label: "Day 1 · Sample Upper", kind: "training", displayId: "Sample / W1 / D1" });
  const exercise = (order: number, name: string, workingSets: string, reps: string) => ({
    id: "sample-ex" + order, dayId: "sample-day", order, name, variation: null, warmupSets: "1", workingSets, reps, load: null, percent1RM: null, rpe: "8", rest: "2 min", notes: null, isOneRepMaxTest: false,
  });
  await db.exercises.bulkAdd([exercise(0, "Sample Bench Press", "3", "5"), exercise(1, "Sample Pull-Up", "3", "8"), exercise(2, "Sample Shoulder Press", "3", "8")] as unknown as ExerciseRecord[]);
  await schedulePlan("sample-plan");
  // An earlier version of this loader put a session on today, which would hide the plan day.
  await db.customWorkouts.delete("sample-c0");
}

async function seedLogs(): Promise<void> {
  // Rows from an earlier version of this loader, saved under keys the app does not read.
  if (await db.bodyWeightEntries.get("sample-w0")) {
    for (const table of [db.bodyWeightEntries, db.waterLogEntries, db.foodLogEntries, db.customWorkouts]) {
      await table.where("id").startsWith("sample-").delete();
    }
  }
  if ((await db.bodyWeightEntries.count()) + (await db.foodLogEntries.count()) + (await db.customWorkouts.count()) > 0) return;
  const day = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
  const at = new Date().toISOString();
  for (let n = 0; n < 14; n++) {
    const d = day(n);
    await db.bodyWeightEntries.put({ id: d, loggedDate: d, weightLbs: 180 + n * 0.3, loggedAt: at });
    await db.sleepEntries.put({ id: d, wakeDate: d, bedTime: "22:30", wakeTime: "06:30", durationMin: 480 - n * 7, rested: 7, loggedAt: at });
    await db.foodLogEntries.put({ id: "sample-f" + n, recipeId: null, recipeName: "Sample meal", proteinPerServing: 120, caloriesPerServing: 1800, carbsPerServing: 150, fatPerServing: 50, servings: 1, mealType: "lunch", loggedDate: d, loggedAt: at });
    await db.waterLogEntries.put({ id: d, loggedDate: d, ounces: 80, loggedAt: at });
    if (n % 2 === 0) await db.recoveryEntries.put({ id: d + ":cardio", loggedDate: d, kind: "cardio", minutes: 12, loggedAt: at });
    if (n % 3 === 2) await db.customWorkouts.put({ id: "sample-c" + n, date: d, title: "Sample session", status: "completed", createdAt: at, endedAt: at });
  }
}
