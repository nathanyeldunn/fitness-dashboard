/** Pure maintenance-calorie and goal-mode math (see DAILY_STATUS_SPEC.md section 7). No database access. */
import type { BodyGoalMode } from "./db/schema";

export const MEASURED_MIN_FOOD_DAYS = 10;
export const MEASURED_MIN_WEIGH_INS = 6;
/** Measured maintenance is only trusted within this fraction of the formula value. */
export const MEASURED_BAND = 0.25;
/** Without a formula to sanity-check against, accept measured values only inside this range. */
const SANE_RANGE: [number, number] = [1000, 6000];
/** Weekly average needs at least this many weigh-ins in each 7-day half to be used. */
export const MIN_WEIGH_INS_PER_HALF = 2;

/** What the last 14 days of logging show. `avgLast7` / `avgPrior7` are mean bodyweights (lb), null when a half has too few weigh-ins. */
export interface IntakeStats {
  daysWithFood: number;
  /** Mean calories over the days that have food logged. */
  avgCalories: number | null;
  weighIns: number;
  avgLast7: number | null;
  avgPrior7: number | null;
}

export type MaintenanceSource = "Estimated" | "Measured";

export interface Maintenance {
  value: number | null;
  source: MaintenanceSource | null;
}

/** Energy-balance estimate: intake minus the daily calories implied by the weekly change in average weight (3500 kcal per lb). */
export function measuredMaintenance(s: IntakeStats): number | null {
  if (s.daysWithFood < MEASURED_MIN_FOOD_DAYS || s.weighIns < MEASURED_MIN_WEIGH_INS) return null;
  if (s.avgCalories === null || s.avgLast7 === null || s.avgPrior7 === null) return null;
  return s.avgCalories - ((s.avgLast7 - s.avgPrior7) * 3500) / 7;
}

/** Measured when it is trustworthy (within +/-25% of the formula), otherwise the formula value labelled "Estimated". */
export function resolveMaintenance(formula: number | null, s: IntakeStats): Maintenance {
  const measured = measuredMaintenance(s);
  if (measured !== null) {
    const ok =
      formula !== null
        ? Math.abs(measured - formula) <= formula * MEASURED_BAND
        : measured >= SANE_RANGE[0] && measured <= SANE_RANGE[1];
    if (ok) return { value: Math.round(measured), source: "Measured" };
  }
  return formula !== null ? { value: formula, source: "Estimated" } : { value: null, source: null };
}

/** Maintenance adjusted by the goal-mode percent (bulk +10 means 1.10x). */
export function targetCalories(maintenance: number, percent: number): number {
  return Math.round(maintenance * (1 + percent / 100));
}

/** How far below maintenance average intake runs, in percent (positive = deficit). Null unless 10+ of 14 days have food. */
export function deficitPercent(maintenance: number | null, s: IntakeStats): number | null {
  if (maintenance === null || maintenance <= 0 || s.avgCalories === null || s.daysWithFood < MEASURED_MIN_FOOD_DAYS) return null;
  return ((maintenance - s.avgCalories) / maintenance) * 100;
}

export const MODE_LABEL: Record<BodyGoalMode, string> = { bulk: "Bulk", cut: "Cut", recomp: "Recomp" };

/** Allowed calorie percent range per mode (recomp is fixed at 0). */
export const PERCENT_RANGE: Record<BodyGoalMode, [number, number]> = { bulk: [5, 15], cut: [-15, -5], recomp: [0, 0] };

/** g per lb of bodyweight. Display only; never changes the protein goal. */
export const PROTEIN_PER_LB: Record<BodyGoalMode, [number, number]> = { bulk: [0.7, 1.0], recomp: [0.7, 1.0], cut: [0.8, 1.2] };

export function proteinHint(mode: BodyGoalMode, bodyweightLbs: number): { minG: number; maxG: number } {
  const [lo, hi] = PROTEIN_PER_LB[mode];
  return { minG: Math.round(bodyweightLbs * lo), maxG: Math.round(bodyweightLbs * hi) };
}
