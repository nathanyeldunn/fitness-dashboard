import { addDaysISO, calculateAge } from "../dateUtils";
import { MIN_WEIGH_INS_PER_HALF, resolveMaintenance, targetCalories, type IntakeStats, type MaintenanceSource } from "../calorieTarget";
import { calculateBMR, calculateTDEE } from "../tdee";
import { getBodyGoalHistory, modeAsOf } from "./bodyGoal";
import { getBodyWeightEntriesInRange, getRollingAverage } from "./bodyWeight";
import { getGoalSettings } from "./goals";
import { getLogEntriesInRange } from "./nutrition";
import type { BodyGoalMode, GoalSettingsRecord } from "./schema";
import { weekStartOf } from "./weekTraining";

export interface CalorieTarget {
  /** Mifflin TDEE from the 7-day average bodyweight; null until the TDEE inputs and a weigh-in exist. */
  formula: number | null;
  maintenance: number | null;
  source: MaintenanceSource | null;
  mode: BodyGoalMode | null;
  percent: number;
  /** Mode target, or the plain formula TDEE while no mode is set (so nothing changes until a mode is picked). */
  target: number | null;
}

/** Mifflin-St Jeor TDEE for a date, using the 7-day average bodyweight as of that date. */
export async function getFormulaTdee(date: string, goals?: GoalSettingsRecord): Promise<number | null> {
  const g = goals ?? (await getGoalSettings());
  if (g.tdeeDateOfBirth == null || g.tdeeSex == null || g.tdeeHeightIn == null || g.tdeeActivityMultiplier == null) return null;
  const rolling = await getRollingAverage(date, 7);
  if (rolling == null) return null;
  return calculateTDEE(calculateBMR(rolling.averageLbs, g.tdeeHeightIn, calculateAge(g.tdeeDateOfBirth, date), g.tdeeSex), g.tdeeActivityMultiplier);
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Food and weigh-in picture for the 14 days ending on `asOf` (inclusive). */
export async function getIntakeStats(asOf: string): Promise<IntakeStats> {
  const start = addDaysISO(asOf, -13);
  const splitStart = addDaysISO(asOf, -6);
  const [food, weights] = await Promise.all([getLogEntriesInRange(start, asOf), getBodyWeightEntriesInRange(start, asOf)]);
  const calsByDay = new Map<string, number>();
  for (const e of food) calsByDay.set(e.loggedDate, (calsByDay.get(e.loggedDate) ?? 0) + e.caloriesPerServing * e.servings);
  const last = weights.filter((w) => w.loggedDate >= splitStart).map((w) => w.weightLbs);
  const prior = weights.filter((w) => w.loggedDate < splitStart).map((w) => w.weightLbs);
  return {
    daysWithFood: calsByDay.size,
    avgCalories: mean([...calsByDay.values()]),
    weighIns: weights.length,
    avgLast7: last.length >= MIN_WEIGH_INS_PER_HALF ? mean(last) : null,
    avgPrior7: prior.length >= MIN_WEIGH_INS_PER_HALF ? mean(prior) : null,
  };
}

/** Maintenance and the calorie target for a date. Measured maintenance is computed as of the week's Sunday, so it changes at most weekly with nothing stored. */
export async function getCalorieTarget(date: string, goals?: GoalSettingsRecord): Promise<CalorieTarget> {
  const [formula, history, stats] = await Promise.all([getFormulaTdee(date, goals), getBodyGoalHistory(), getIntakeStats(weekStartOf(date))]);
  const { value: maintenance, source } = resolveMaintenance(formula, stats);
  const row = modeAsOf(history, date);
  const target = row ? (maintenance !== null ? targetCalories(maintenance, row.percent) : null) : formula;
  return { formula, maintenance, source, mode: row?.mode ?? null, percent: row?.percent ?? 0, target };
}
