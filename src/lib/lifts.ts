export const CANONICAL_LIFTS = ["squat", "bench", "deadlift", "ohp"] as const;
export type CanonicalLift = (typeof CANONICAL_LIFTS)[number];

export const LIFT_LABELS: Record<CanonicalLift, string> = {
  squat: "Squat",
  bench: "Bench",
  deadlift: "Deadlift",
  ohp: "OHP",
};

/** Same keyword logic the parser uses to suggest a 1RM-test exercise, applied to plain exercise names. */
export function detectCanonicalLift(exerciseName: string): CanonicalLift | null {
  const name = exerciseName.toLowerCase();
  if (name.includes("deadlift")) return "deadlift";
  if (name.includes("squat")) return "squat";
  if (name.includes("bench")) return "bench";
  if (name.includes("overhead press") || /\bohp\b/.test(name)) return "ohp";
  return null;
}

interface PercentRange {
  low: number;
  high: number;
}

/** Parses "82.5-87.5%" or "75%" into a {low, high} range (equal when it's a single value). */
export function parsePercentRange(text: string): PercentRange | null {
  const matches = text.match(/\d+(\.\d+)?/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map(Number);
  return { low: Math.min(...nums), high: Math.max(...nums) };
}

/** Epley formula: 1RM = weight * (1 + reps / 30). */
export function epley1RM(weight: number, reps: number): number {
  if (reps <= 0 || weight <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

const ROUNDING_INCREMENT_LBS = 5;

/** Rounds to the nearest loadable increment (5 lb). */
export function roundToPlate(value: number): number {
  return Math.round(value / ROUNDING_INCREMENT_LBS) * ROUNDING_INCREMENT_LBS;
}

export interface LoadRange {
  low: number;
  high: number;
}

/** Computes a prescribed load range from a training max and a "%1RM" cell's text, rounded to the nearest 5 lb. */
export function computeLoadFromPercent(trainingMax: number, percentText: string): LoadRange | null {
  const range = parsePercentRange(percentText);
  if (!range) return null;
  return {
    low: roundToPlate(trainingMax * (range.low / 100)),
    high: roundToPlate(trainingMax * (range.high / 100)),
  };
}
