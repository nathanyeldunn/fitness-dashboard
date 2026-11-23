import { todayISO } from "../dateUtils";
import { getCalorieTarget } from "./calorieTarget";
import { getGoalSettings } from "./goals";
import { computeDailyTotals, getLogEntriesForDate, type DailyTotals } from "./nutrition";
import type { FoodLogEntryRecord, GoalSettingsRecord } from "./schema";

export interface NutritionSnapshot {
  totals: DailyTotals;
  goals: GoalSettingsRecord;
  /** Goal-mode calorie target (maintenance x mode percent); plain Mifflin TDEE while no mode is set. Null until TDEE inputs and a bodyweight exist. */
  calorieGoal: number | null;
  entries: FoodLogEntryRecord[];
}

/** Today's food totals against goals — the same figures NutritionSummary shows for a day. */
export async function getNutritionSnapshot(date = todayISO()): Promise<NutritionSnapshot> {
  const goals = await getGoalSettings();
  const [entries, target] = await Promise.all([getLogEntriesForDate(date), getCalorieTarget(date, goals)]);
  const calorieGoal = target.target;
  return { totals: computeDailyTotals(entries), goals, calorieGoal, entries };
}
