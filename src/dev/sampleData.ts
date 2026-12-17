/**
 * Fake data for previewing the redesign. Dev server only (main.tsx loads it behind
 * import.meta.env.DEV and ?sample), so it is not part of the built app. Does nothing
 * if anything is already logged.
 */
import { db } from "../lib/db/database";

export async function loadSampleData(): Promise<void> {
  if ((await db.bodyWeightEntries.count()) + (await db.foodLogEntries.count()) + (await db.customWorkouts.count()) > 0) return;
  const day = (n: number) => new Date(Date.now() - n * 864e5).toLocaleDateString("en-CA");
  const at = new Date().toISOString();
  for (let n = 0; n < 14; n++) {
    const d = day(n);
    await db.bodyWeightEntries.put({ id: "sample-w" + n, loggedDate: d, weightLbs: 180 + n * 0.3, loggedAt: at });
    await db.sleepEntries.put({ id: d, wakeDate: d, bedTime: "22:30", wakeTime: "06:30", durationMin: 480 - n * 7, rested: 7, loggedAt: at });
    await db.foodLogEntries.put({ id: "sample-f" + n, recipeId: null, recipeName: "Sample meal", proteinPerServing: 120, caloriesPerServing: 1800, carbsPerServing: 150, fatPerServing: 50, servings: 1, mealType: "lunch", loggedDate: d, loggedAt: at });
    await db.waterLogEntries.put({ id: "sample-h" + n, loggedDate: d, ounces: 80, loggedAt: at });
    if (n % 2 === 0) await db.recoveryEntries.put({ id: d + ":cardio", loggedDate: d, kind: "cardio", minutes: 12, loggedAt: at });
    if (n % 3 === 0) await db.customWorkouts.put({ id: "sample-c" + n, date: d, title: "Sample session", status: "completed", createdAt: at, endedAt: at });
  }
}
