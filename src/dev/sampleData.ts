import { getCalorieTarget } from "../lib/db/calorieTarget";
/**
 * Fake data for previewing the redesign. Dev server only (main.tsx loads it behind
 * import.meta.env.DEV and ?sample), so it is not part of the built app. Does nothing
 * over existing data: logs are seeded only into an empty database, the plan only
 * when there is no plan.
 */
import { schedulePlan } from "../lib/db/calendar";
import { db } from "../lib/db/database";
import { getGoalSettings } from "../lib/db/goals";
import { createRecipe } from "../lib/db/nutrition";
import type { ExerciseRecord } from "../lib/db/schema";
import type { CanonicalLift } from "../lib/lifts";
import type { Subgroup } from "../lib/muscles";

export async function loadSampleData(): Promise<void> {
  await seedLogs();
  await seedPlan();
  await seedHistory();
  await seedRecovery();
  await seedStreak();
  if ((await db.recipes.count()) === 0) {
    await createRecipe({ name: "Sample oats", proteinPerServing: 30, caloriesPerServing: 420, carbsPerServing: 50, fatPerServing: 10 });
  }
}

/** A month of made-up cardio and sauna days and nights, filling only what is missing. */
async function seedRecovery(): Promise<void> {
  if (!(await db.plans.get("sample-plan"))) return;
  for (let n = 34; n >= 0; n--) {
    const d = new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
    const loggedAt = new Date(`${d}T12:00:00`).toISOString();
    const add = async (kind: "cardio" | "sauna", minutes: number) => {
      if (!(await db.recoveryEntries.get(`${d}:${kind}`))) await db.recoveryEntries.put({ id: `${d}:${kind}`, loggedDate: d, kind, minutes, loggedAt });
    };
    if (n % 3 !== 2) await add("cardio", 12);
    if (n % 2 === 0) await add("sauna", 20);
    if (!(await db.sleepEntries.get(d))) await db.sleepEntries.put({ id: d, wakeDate: d, bedTime: "22:45", wakeTime: "06:15", durationMin: 450, rested: 7, loggedAt });
  }
}

/** Twelve days that meet every goal, so the Locked In streak has something to show. */
async function seedStreak(): Promise<void> {
  if (!(await db.plans.get("sample-plan")) || (await db.foodLogEntries.get("sample-streak-1"))) return;
  const goals = await getGoalSettings();
  const today = new Date().toLocaleDateString("en-CA");
  const calories = (await getCalorieTarget(today)).target ?? 2400;
  for (let n = 12; n >= 1; n--) {
    const d = new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
    const loggedAt = new Date(`${d}T20:00:00`).toISOString();
    await db.foodLogEntries.where("loggedDate").equals(d).and((e) => e.id.startsWith("sample")).delete();
    await db.foodLogEntries.put({ id: "sample-streak-" + n, recipeId: null, recipeName: "Sample meal", proteinPerServing: goals.proteinGoalG + 5, caloriesPerServing: calories, carbsPerServing: 220, fatPerServing: 70, servings: 1, mealType: "dinner", loggedDate: d, loggedAt });
    await db.waterLogEntries.put({ id: d, loggedDate: d, ounces: Math.ceil(goals.waterGoalGal * 128), loggedAt });
    await db.sleepEntries.put({ id: d, wakeDate: d, bedTime: "22:30", wakeTime: "06:30", durationMin: 480, rested: 8, loggedAt });
    await db.recoveryEntries.put({ id: `${d}:cardio`, loggedDate: d, kind: "cardio", minutes: 12, loggedAt });
    await db.recoveryEntries.put({ id: `${d}:sauna`, loggedDate: d, kind: "sauna", minutes: 20, loggedAt });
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

/**
 * Ten weeks of made-up lifting and daily logs ending yesterday, so past months
 * have something to show. Only adds to a database that already holds sample data.
 */
async function seedHistory(): Promise<void> {
  if (!(await db.plans.get("sample-plan")) || (await db.trainingMaxes.get("sample-tm-ohp-10"))) return;
  // Clear the empty two-week placeholders and any half-finished history first: one workout per date.
  for (const table of [db.customWorkouts, db.customExercises, db.performedSets]) {
    await table.where("id").startsWith("sample-c").delete();
    await table.where("id").startsWith("sample-h").delete();
  }
  const date = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
  const stamp = (d: string) => new Date(`${d}T18:00:00`).toISOString();
  type Lift = [name: string, start: number, perWeek: number, reps: number];
  const sessions: Lift[][] = [
    [["Back Squat", 275, 6, 5], ["Leg Curl", 90, 2.5, 10]],
    [["Bench Press", 190, 3, 5], ["Barbell Row", 155, 2.5, 8], ["Triceps Pushdown", 60, 2.5, 12]],
    [["Deadlift", 325, 7, 4], ["Lat Pulldown", 140, 2.5, 10]],
    [["Overhead Press", 115, 2, 5], ["Lateral Raise", 20, 0, 15], ["Barbell Curl", 70, 1, 10]],
  ];
  const round = (w: number) => String(Math.round(w / 2.5) * 2.5);
  for (let n = 69; n >= 1; n--) {
    const d = date(n);
    const slot = [1, 2, 4, 5].indexOf(new Date(`${d}T12:00:00`).getDay());
    if (slot < 0 || (await db.customWorkouts.where("date").equals(d).count()) > 0) continue;
    const id = "sample-h-" + d;
    const week = Math.floor((69 - n) / 7);
    await db.customWorkouts.put({ id, date: d, title: "Sample session", status: "completed", createdAt: stamp(d), endedAt: stamp(d) });
    for (const [order, [name, start, perWeek, reps]] of sessions[slot].entries()) {
      const exerciseId = `${id}-x${order}`;
      await db.customExercises.put({ id: exerciseId, customWorkoutId: id, order, name, variation: null, setType: "weightReps", isOneRepMaxTest: false, canonicalLift: null, notes: null, warmupSets: "1", workingSets: "3", reps: String(reps) } as never);
      for (let set = 1; set <= 3; set++) {
        await db.performedSets.put({ id: `${exerciseId}-s${set}`, exerciseId, setNumber: set, weight: round(start + perWeek * week), reps: String(reps), rpe: "8", setRole: "working", completed: true } as never);
      }
    }
  }

  const tags: [string, Subgroup, Subgroup | null][] = [
    ["Back Squat", "quads", "glutes"], ["Leg Curl", "hamstrings", null], ["Bench Press", "chest", "triceps"], ["Barbell Row", "lats", "biceps"],
    ["Triceps Pushdown", "triceps", null], ["Deadlift", "hamstrings", "lowBack"], ["Lat Pulldown", "lats", "biceps"],
    ["Overhead Press", "frontDelts", "triceps"], ["Lateral Raise", "sideDelts", null], ["Barbell Curl", "biceps", null],
  ];
  for (const [name, primary, secondary] of tags) await db.exerciseMuscleTags.put({ key: name.toLowerCase(), name, primary, secondary });

  for (let n = 69; n >= 1; n--) {
    const d = date(n);
    if (!(await db.bodyWeightEntries.get(d))) await db.bodyWeightEntries.put({ id: d, loggedDate: d, weightLbs: Math.round((178 + n * 0.07 + (n % 3) * 0.3) * 10) / 10, loggedAt: stamp(d) });
    if (!(await db.sleepEntries.get(d))) await db.sleepEntries.put({ id: d, wakeDate: d, bedTime: "22:45", wakeTime: "06:30", durationMin: 420 + (n % 5) * 18, rested: 5 + (n % 4), loggedAt: stamp(d) });
    if (!(await db.waterLogEntries.get(d))) await db.waterLogEntries.put({ id: d, loggedDate: d, ounces: 80 + (n % 4) * 16, loggedAt: stamp(d) });
    if (n >= 14) await db.foodLogEntries.put({ id: "sample-hf" + n, recipeId: null, recipeName: "Sample meal", proteinPerServing: 160 + (n % 4) * 8, caloriesPerServing: 2300 + (n % 5) * 80, carbsPerServing: 220, fatPerServing: 70, servings: 1, mealType: "dinner", loggedDate: d, loggedAt: stamp(d) });
  }

  const goals = await getGoalSettings();
  if (!goals.tdeeSex) await db.goalSettings.put({ ...goals, tdeeSex: "male" });

  // Training maxes at the start of each block.
  const blocks: [daysAgo: number, maxes: [CanonicalLift, number][]][] = [
    [66, [["squat", 315], ["bench", 220], ["deadlift", 375], ["ohp", 135]]],
    [38, [["squat", 335], ["bench", 230], ["deadlift", 400], ["ohp", 140]]],
    [10, [["squat", 355], ["bench", 240], ["deadlift", 425], ["ohp", 145]]],
  ];
  for (const [ago, maxes] of blocks) {
    for (const [lift, value] of maxes) {
      await db.trainingMaxes.put({ id: `sample-tm-${lift}-${ago}`, lift, value, source: "manual", sourcePlanId: null, sourceDayId: null, sourceExerciseId: null, createdAt: stamp(date(ago)) });
    }
  }
}
