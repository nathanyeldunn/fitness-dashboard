import { addDaysISO } from "../lib/dateUtils";
import { getAllRecipes, getLogEntriesInRange } from "../lib/db/nutrition";
import type { FoodLogEntryRecord } from "../lib/db/schema";
import { getSupplementLogEntriesForDate, getSupplements } from "../lib/db/supplements";
import { getNutritionSnapshot } from "../lib/db/todayNutrition";
import { getWaterEntriesInRange, getWaterEntry } from "../lib/db/water";

export const r0 = (n: number) => Math.round(n);
export const share = (v: number, goal: number | null) => (goal && goal > 0 ? v / goal : 0);
export const proteinOf = (e: FoodLogEntryRecord) => e.proteinPerServing * e.servings;

export async function loadNutrition(date: string) {
  const [snap, week, waterWeek, water, recipes, supplements, taken] = await Promise.all([
    getNutritionSnapshot(date),
    getLogEntriesInRange(addDaysISO(date, -6), date),
    getWaterEntriesInRange(addDaysISO(date, -6), date),
    getWaterEntry(date),
    getAllRecipes(),
    getSupplements(),
    getSupplementLogEntriesForDate(date),
  ]);
  return { snap, week, waterWeek, ounces: water?.ounces ?? 0, recipes, supplements, taken: new Set(taken.map((t) => t.supplementId)), doses: taken };
}

export type NutritionData = Awaited<ReturnType<typeof loadNutrition>>;
