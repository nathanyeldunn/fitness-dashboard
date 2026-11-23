import { nutritionScore } from "./nutrition";
import { recoveryScore } from "./recovery";
import { sleepScore } from "./sleep";
import { strengthScore } from "./strength";
import { trainingScore } from "./training";
import { COMPONENT_ORDER, WEIGHTS, type ComponentKey, type ComponentResult, type ConsistencyInput, type DailyStatus, type DailyStatusInputs, type StatusLabel } from "./types";

export const CAP_VALUE = 70;
export const CAP_THRESHOLD = 50;
/** Below this share of total weight present, no score is shown. */
export const MIN_PRESENT_WEIGHT = 50;

export function consistencyScore(c: ConsistencyInput): number | null {
  if (!c.anyFoodEver) return null;
  const logging = 100 * (0.7 * Math.min(1, c.daysWithFood / 6) + 0.3 * Math.min(1, c.weighIns / 3));
  return c.body.score === null ? logging : 0.5 * logging + 0.5 * c.body.score;
}

export function statusLabel(score: number): StatusLabel {
  if (score >= 90) return "Excellent";
  if (score >= 75) return "Good";
  if (score >= 50) return "Fair";
  return "Poor";
}

/**
 * The single source of truth for the Daily Status score. Pure: Home, the detail page and the 7-day trend all call this.
 * Missing components are dropped and the remaining weights rescale. If Sleep or (final) Nutrition is under 50, the result is capped at 70.
 * Rounding is left to the caller; everything here stays a float.
 */
export function computeDailyStatus(inputs: DailyStatusInputs): DailyStatus {
  const sleep = inputs.sleep ? sleepScore(inputs.sleep) : null;
  const nutrition = nutritionScore(inputs.nutrition);
  const training = trainingScore(inputs.training);
  const consistencyFlags = inputs.consistency.body.flags;

  const components: ComponentResult[] = [
    { key: "sleep", weight: WEIGHTS.sleep, score: sleep?.score ?? null, flags: sleep?.flags ?? [] },
    { key: "nutrition", weight: WEIGHTS.nutrition, score: nutrition.score, provisional: nutrition.provisional, flags: nutrition.flags },
    { key: "training", weight: WEIGHTS.training, score: training.score, flags: training.flags },
    { key: "recovery", weight: WEIGHTS.recovery, score: recoveryScore(inputs.recovery), flags: [] },
    { key: "strength", weight: WEIGHTS.strength, score: strengthScore(inputs.strength), flags: [] },
    { key: "consistency", weight: WEIGHTS.consistency, score: consistencyScore(inputs.consistency), flags: consistencyFlags },
  ];
  // Keep the declared order regardless of how the list above is edited.
  components.sort((a, b) => COMPONENT_ORDER.indexOf(a.key) - COMPONENT_ORDER.indexOf(b.key));

  const present = components.filter((c) => c.score !== null);
  const presentWeight = present.reduce((s, c) => s + c.weight, 0);
  const missing = components.filter((c) => c.score === null).map((c) => c.key);

  if (presentWeight < MIN_PRESENT_WEIGHT) {
    return { components, raw: null, final: null, capped: false, capReasons: [], presentCount: present.length, label: null, missing };
  }

  const raw = present.reduce((s, c) => s + c.weight * (c.score as number), 0) / presentWeight;
  const capReasons: ComponentKey[] = [];
  for (const c of present) {
    if ((c.key === "sleep" || c.key === "nutrition") && !c.provisional && (c.score as number) < CAP_THRESHOLD) capReasons.push(c.key);
  }
  const capped = capReasons.length > 0 && raw > CAP_VALUE;
  const final = capped ? CAP_VALUE : raw;
  return { components, raw, final, capped, capReasons, presentCount: present.length, label: statusLabel(Math.round(final)), missing };
}
