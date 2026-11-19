import { calculateAge, todayISO } from "../dateUtils";
import { calculateBMR, calculateTDEE } from "../tdee";
import { getRollingAverage } from "./bodyWeight";
import { getGoalSettings } from "./goals";
import { computeDailyTotals, getLogEntriesForDate, type DailyTotals } from "./nutrition";
import type { FoodLogEntryRecord, GoalSettingsRecord } from "./schema";

export interface NutritionSnapshot {
  totals: DailyTotals;
  goals: GoalSettingsRecord;
  /** TDEE-derived calorie target (same as the Calendar day panel's ring); null until TDEE inputs and a bodyweight exist. */
  calorieGoal: number | null;
  entries: FoodLogEntryRecord[];
}

/** Today's food totals against goals — the same figures NutritionSummary shows for a day. */
export async function getNutritionSnapshot(date = todayISO()): Promise<NutritionSnapshot> {
  const [goals, entries, rolling] = await Promise.all([getGoalSettings(), getLogEntriesForDate(date), getRollingAverage(date, 7)]);
  const tdeeReady =
    goals.tdeeDateOfBirth != null &&
    goals.tdeeSex != null &&
    goals.tdeeHeightIn != null &&
    goals.tdeeActivityMultiplier != null;
  const calorieGoal =
    tdeeReady && rolling != null
      ? calculateTDEE(
          calculateBMR(rolling.averageLbs, goals.tdeeHeightIn!, calculateAge(goals.tdeeDateOfBirth!, date), goals.tdeeSex!),
          goals.tdeeActivityMultiplier!,
        )
      : null;
  return { totals: computeDailyTotals(entries), goals, calorieGoal, entries };
}
