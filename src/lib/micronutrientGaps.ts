import { MICRO_DEFS, type MicroKey } from "./micronutrients";
import type { MicroRollupRow } from "./db/micronutrientRollup";

/** Shortfall tiers by percent of daily target. "met" is 100% or more. */
export type GapTier = "met" | "near" | "low" | "very-low";

export function gapTier(pct: number): GapTier {
  if (pct >= 1) return "met";
  if (pct >= 0.75) return "near";
  if (pct >= 0.5) return "low";
  return "very-low";
}

export interface GapRow {
  key: MicroKey;
  label: string;
  unit: string;
  percent: number;
  tier: GapTier;
  /** Some logged foods had no value for this nutrient, so the figure is a lower bound. */
  lowerBound: boolean;
}

export interface SodiumRow {
  total: number;
  cap: number;
  percentOfCap: number;
  over: boolean;
  lowerBound: boolean;
}

export interface MicroGaps {
  /** Every nutrient with a target except sodium, lowest percent first. */
  rows: GapRow[];
  /** Nutrients under 100% of target. */
  belowCount: number;
  sodium: SodiumRow | null;
}

const LABELS: Record<string, string> = { vitaminD: "Vitamin D", vitaminARae: "Vitamin A", folateDfe: "Folate" };

export function microLabel(key: MicroKey): string {
  return LABELS[key] ?? MICRO_DEFS.find((d) => d.key === key)!.label;
}

/** Folate is tracked twice (total and DFE); only DFE has a target, so rows without a target drop out. Sodium is a cap, so it's reported apart and never counts as a gap. */
export function computeMicroGaps(rows: MicroRollupRow[], foodEntryCount: number): MicroGaps {
  const out: GapRow[] = [];
  let sodium: SodiumRow | null = null;
  for (const r of rows) {
    if (!r.target || r.percentOfTarget === null) continue;
    const lowerBound = r.unknownCount > 0 && foodEntryCount > 0;
    if (r.key === "sodium") {
      const cap = r.target.cdrr ?? r.target.ul;
      if (cap) sodium = { total: r.total, cap, percentOfCap: r.total / cap, over: r.total > cap, lowerBound };
      continue;
    }
    const def = MICRO_DEFS.find((d) => d.key === r.key)!;
    out.push({ key: r.key, label: microLabel(r.key), unit: def.unit, percent: r.percentOfTarget, tier: gapTier(r.percentOfTarget), lowerBound });
  }
  out.sort((a, b) => a.percent - b.percent);
  return { rows: out, belowCount: out.filter((r) => r.tier !== "met").length, sodium };
}
