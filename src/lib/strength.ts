/** Pure strength-view math: plate loading, DOTS, 1000 lb club milestones, and e1RM windows. No DB access here. */
import type { CanonicalLift } from "./lifts";

export const BIG_3: readonly CanonicalLift[] = ["squat", "bench", "deadlift"];
export const BIG_4: readonly CanonicalLift[] = ["squat", "bench", "deadlift", "ohp"];

export const BAR_WEIGHT_LBS = 45;
export const PLATE_SIZES_LBS = [45, 25, 10, 5, 2.5] as const;
export type PlateSize = (typeof PLATE_SIZES_LBS)[number];

/** Plates per side for a bar total, greedy from 45 down. Rounds to the nearest loadable 5 lb (2.5 lb per side); anything at or under the bare bar returns no plates. */
export function platesPerSide(totalLbs: number): PlateSize[] {
  if (!Number.isFinite(totalLbs) || totalLbs <= BAR_WEIGHT_LBS) return [];
  const rounded = Math.round(totalLbs / 5) * 5;
  let remaining = (rounded - BAR_WEIGHT_LBS) / 2;
  const out: PlateSize[] = [];
  for (const p of PLATE_SIZES_LBS) {
    while (remaining >= p - 1e-9) {
      out.push(p);
      remaining -= p;
    }
  }
  return out;
}

const LBS_PER_KG = 2.2046226218;

// IPF DOTS polynomial coefficients (a..e), per sex.
const DOTS_COEFFS = {
  male: { a: -307.75076, b: 24.0900756, c: -0.1918759221, d: 0.0007391293, e: -0.000001093, min: 40, max: 210 },
  female: { a: -57.96288, b: 13.6175032, c: -0.1126655495, d: 0.0005158568, e: -0.0000010706, min: 40, max: 150 },
} as const;

/** DOTS score for a total and bodyweight (both lbs). Bodyweight is clamped to the formula's valid kg range. */
export function dotsScore(totalLbs: number, bodyweightLbs: number, sex: "male" | "female"): number {
  const k = DOTS_COEFFS[sex];
  const bw = Math.min(k.max, Math.max(k.min, bodyweightLbs / LBS_PER_KG));
  const denom = k.a + k.b * bw + k.c * bw ** 2 + k.d * bw ** 3 + k.e * bw ** 4;
  return ((totalLbs / LBS_PER_KG) * 500) / denom;
}

export const CLUB_BASE = 1000;
export const MILESTONE_STEP = 100;

/** Highest milestone reached: 0 until the 1000 lb club, then 1000, 1100, 1200... */
export function achievedMilestone(total: number): number {
  if (total < CLUB_BASE) return 0;
  return Math.floor(total / MILESTONE_STEP) * MILESTONE_STEP;
}

/** The target currently being chased: 1000 first, then the next 100 above the total. */
export function nextMilestone(total: number): number {
  return Math.max(CLUB_BASE, (Math.floor(total / MILESTONE_STEP) + 1) * MILESTONE_STEP);
}

/** Progress toward the next milestone, 0..1. Before 1000 it's total/1000; after, progress within the current 100 lb step. */
export function milestoneProgress(total: number): number {
  const target = nextMilestone(total);
  const base = target === CLUB_BASE ? 0 : target - MILESTONE_STEP;
  return Math.min(1, Math.max(0, (total - base) / (target - base)));
}

/** Rounds an e1RM to the nearest loadable 5 lb. */
export function roundTo5(value: number): number {
  return Math.round(value / 5) * 5;
}

export const CURRENT_WINDOW_DAYS = 28;

export interface E1RMPoint {
  date: string;
  value: number;
}

/** Best value among points dated within the `windowDays` ending on `asOf` (inclusive). Null window = no lower bound (best ever). */
export function bestAsOf(points: E1RMPoint[], asOf: string, windowDays: number | null, addDays: (d: string, n: number) => string): number | null {
  const start = windowDays === null ? null : addDays(asOf, -(windowDays - 1));
  let best: number | null = null;
  for (const p of points) {
    if (p.date > asOf) continue;
    if (start !== null && p.date < start) continue;
    if (best === null || p.value > best) best = p.value;
  }
  return best;
}

const VARIATION_WORDS =
  /romanian|\brdl\b|stiff|front|goblet|split|bulgarian|hack|pause|deficit|close.?grip|incline|decline|dumbbell|\bdb\b|smith|machine|landmine|seated|push press|leg press|single.?leg|1.?leg|box|zercher|jefferson|safety|cambered|\bband|chain|\bpin\b|rack pull|block|tempo|spoto|floor press|reverse grip|wide.?grip|cable|kettlebell|\bkb\b|\bsl\b|good morning|jump|curl/;

/** Strict name match for the lifts the strength view tracks: the competition-style barbell lift only, so variations (RDL, front squat, incline bench...) don't pollute the e1RM. */
export function strictLiftFromName(name: string): CanonicalLift | null {
  const n = name.toLowerCase();
  if (VARIATION_WORDS.test(n)) return null;
  if (n.includes("deadlift")) return "deadlift";
  if (n.includes("squat")) return "squat";
  if (n.includes("bench")) return "bench";
  if (n.includes("overhead press") || n.includes("military press") || /\bohp\b/.test(n) || /^(standing )?(barbell )?(shoulder )?press$/.test(n.trim())) return "ohp";
  return null;
}

/** Typical Big 4 proportions (relative to bench = 1) used only to flag a relatively weaker lift, not to judge absolute strength. */
const TYPICAL_PROPORTIONS: Record<CanonicalLift, number> = { squat: 1.3, bench: 1, deadlift: 1.55, ohp: 0.65 };

/** The lift furthest below typical proportions (needs at least 3 lifts with data and a >10% shortfall), else null. */
export function weakestRelativeLift(values: Partial<Record<CanonicalLift, number | null>>): CanonicalLift | null {
  const present = BIG_4.filter((l) => (values[l] ?? 0) > 0);
  if (present.length < 3) return null;
  const sumV = present.reduce((s, l) => s + (values[l] as number), 0);
  const sumP = present.reduce((s, l) => s + TYPICAL_PROPORTIONS[l], 0);
  let worst: CanonicalLift | null = null;
  let worstRatio = 0.9;
  for (const l of present) {
    const ratio = (values[l] as number) / sumV / (TYPICAL_PROPORTIONS[l] / sumP);
    if (ratio < worstRatio) {
      worstRatio = ratio;
      worst = l;
    }
  }
  return worst;
}

/**
 * "Current" e1RM as of a date: the best value within the 28 days ending on that lift's most recent
 * data point on or before `asOf`. Anchoring to the last time the lift was actually trained (not to today)
 * means a long break keeps your last real number, while an old peak from before the break drops out.
 */
export function currentE1RM(points: E1RMPoint[], asOf: string, addDays: (d: string, n: number) => string): number | null {
  let latest: string | null = null;
  for (const p of points) if (p.date <= asOf && (latest === null || p.date > latest)) latest = p.date;
  if (latest === null) return null;
  return bestAsOf(points, latest, CURRENT_WINDOW_DAYS, addDays);
}
