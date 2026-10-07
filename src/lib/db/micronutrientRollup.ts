import { getDriTargets, type DriProfile, type DriTarget } from "../dri";
import { MICRO_DEFS, type MicroKey } from "../micronutrients";
import { calculateAge } from "../dateUtils";
import { getGoalSettings } from "./goals";
import type { FoodLogEntryRecord, SupplementLogEntryRecord } from "./schema";

/** DRI lookup inputs from the saved profile as of `asOfISO`, or null until sex and date of birth are set (smoker defaults to false). */
export async function getDriProfile(asOfISO: string): Promise<DriProfile | null> {
  const g = await getGoalSettings();
  if (!g.tdeeSex || !g.tdeeDateOfBirth) return null;
  return { sex: g.tdeeSex, ageYears: calculateAge(g.tdeeDateOfBirth, asOfISO), smoker: g.smoker };
}

export interface MicroRollupRow {
  key: MicroKey;
  /** Food (known amounts) plus supplements. Not a true total when unknownCount > 0. */
  total: number;
  /** Known amounts from foods and recipes only. */
  foodTotal: number;
  /** Amounts from logged supplements only. */
  supplementTotal: number;
  /** Logs that had a value for this nutrient (0 counts as a value). */
  knownCount: number;
  /** Logs where the value was null/unknown, including logs with no micro data at all. */
  unknownCount: number;
  target: DriTarget | null;
  /** total / target.target, or null when there is no target. Stays a lower bound while unknownCount > 0. */
  percentOfTarget: number | null;
  /** Supplemental intake crossed the UL (supplement-only ULs ignore food). */
  ulExceeded: boolean;
}

/**
 * Sums the day's known amounts per nutrient and tracks coverage separately, so
 * a day of branded foods (mostly null) never reads as a true zero. Food entries
 * are per-serving snapshots, multiplied by their servings; supplement entries
 * are one dose each. Coverage counts apply to food entries only. Supplement-
 * only ULs (see dri.ts) are judged on supplement intake alone, so food never
 * trips them; other ULs are judged on food + supplements.
 */
export function computeMicronutrientRollup(
  entries: FoodLogEntryRecord[],
  profile: DriProfile | null,
  supplementEntries: SupplementLogEntryRecord[] = [],
): MicroRollupRow[] {
  const targets = profile ? getDriTargets(profile) : null;
  return MICRO_DEFS.map((def) => {
    let foodTotal = 0;
    let knownCount = 0;
    let unknownCount = 0;
    for (const e of entries) {
      const v = e.micros?.values[def.key] ?? null;
      if (v === null) {
        unknownCount += 1;
      } else {
        foodTotal += v * e.servings;
        knownCount += 1;
      }
    }
    const supplementTotal = supplementEntries.reduce((sum, s) => sum + (s.micros?.[def.key] ?? 0), 0);
    const total = foodTotal + supplementTotal;
    const target = targets?.[def.key] ?? null;
    const ulExceeded =
      !!target && target.ul !== null && (target.ulSupplementalOnly ? supplementTotal : total) > target.ul;
    return {
      key: def.key,
      total,
      foodTotal,
      supplementTotal,
      knownCount,
      unknownCount,
      target,
      percentOfTarget: target ? total / target.target : null,
      ulExceeded,
    };
  });
}
