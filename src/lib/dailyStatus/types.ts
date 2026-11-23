/** Pure input/output types for the Daily Status calculator (see DAILY_STATUS_SPEC.md). Nothing here touches the database. */
import type { BodyGoalMode } from "../db/schema";

export type ComponentKey = "sleep" | "nutrition" | "training" | "recovery" | "strength" | "consistency";

export const WEIGHTS: Record<ComponentKey, number> = {
  sleep: 25,
  nutrition: 20,
  training: 18,
  recovery: 15,
  strength: 12,
  consistency: 10,
};

export const COMPONENT_ORDER: ComponentKey[] = ["sleep", "nutrition", "training", "recovery", "strength", "consistency"];

export interface ComponentResult {
  key: ComponentKey;
  weight: number;
  /** 0-100 float, or null when the component is missing (dropped from the score and the weights rescaled). */
  score: number | null;
  /** True for today's nutrition before 21:00: shown, counted, but never allowed to trigger the cap. */
  provisional?: boolean;
  flags: string[];
}

export interface SleepInput {
  durationMin: number;
  /** 1-10, or null when not rated. */
  rested: number | null;
  targetMinH: number;
  targetMaxH: number;
}

export interface NutritionInput {
  /** Protein grams for the date; null when no food was logged. */
  protein: number | null;
  proteinGoal: number;
  /** True when scoring today (enables provisional pace scoring). */
  isToday: boolean;
  /** Local time as a decimal hour (13.5 = 1:30 PM). Only used when isToday. */
  hourDecimal: number;
}

export interface TrainingInput {
  /** Completed training days in the rolling 7 days. */
  done: number;
  goal: number;
  anyWorkoutEver: boolean;
  hardSetsLast7: number;
  /** Hard sets of the 3 prior 7-day windows (any length; fewer is fine). */
  priorHardSets: number[];
}

export interface ModalityInput {
  /** True once the modality has at least one entry ever. */
  adopted: boolean;
  /** Minutes for each of the last 7 days (missing day = 0). */
  minutesByDay: number[];
  minutesGoal: number;
  daysGoal: number;
}

export interface RecoveryInput {
  cardio: ModalityInput;
  sauna: ModalityInput;
}

export interface StrengthInput {
  /** Big 3 current e1RM total; null if any lift has no data. */
  fullTotal: number | null;
  fullTotal30dAgo: number | null;
  /** DOTS now and 30 days ago; null when sex or bodyweight is unavailable. */
  dotsNow: number | null;
  dots30dAgo: number | null;
}

export interface BodyInput {
  mode: BodyGoalMode | null;
  /** 7-day average bodyweight (lb) as of the date; null if under 3 weigh-ins. */
  avgNow: number | null;
  /** 7-day average one week earlier, for the stability fallback. */
  avgWeekAgo: number | null;
  /** 7-day average at the start of the comparison window (28 days back, or 14 when that is unusable). */
  avgWindowAgo: number | null;
  windowDays: number;
  /** Big 3 total change over 30 days, percent. */
  strengthPct: number | null;
  /** 7-day average of protein / goal (1 = on goal). */
  proteinAdherence: number | null;
  /** Average completed sessions per week over the last 14 days. */
  sessionsPerWeek: number | null;
  /** Percent below maintenance calories (positive = deficit, negative = surplus); null when calories are not reliable. */
  deficitPct: number | null;
}

export interface BodyResult {
  score: number | null;
  source: "mode" | "stability" | null;
  flags: string[];
}

export interface ConsistencyInput {
  anyFoodEver: boolean;
  daysWithFood: number;
  weighIns: number;
  body: BodyResult;
}

export interface DailyStatusInputs {
  sleep: SleepInput | null;
  nutrition: NutritionInput;
  training: TrainingInput;
  recovery: RecoveryInput;
  strength: StrengthInput;
  consistency: ConsistencyInput;
}

export type StatusLabel = "Poor" | "Fair" | "Good" | "Excellent";

export interface DailyStatus {
  components: ComponentResult[];
  /** Weighted score before the cap; null when under 50% of the weight is present. */
  raw: number | null;
  /** Score after the cap; null when raw is null. */
  final: number | null;
  capped: boolean;
  /** Which components triggered the cap. */
  capReasons: ComponentKey[];
  presentCount: number;
  label: StatusLabel | null;
  /** Keys of components that are missing, for "log this" prompts. */
  missing: ComponentKey[];
}
