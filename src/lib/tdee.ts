export type Sex = "male" | "female";

export interface ActivityLevelOption {
  value: number;
  label: string;
}

export const ACTIVITY_LEVELS: ActivityLevelOption[] = [
  { value: 1.2, label: "Sedentary (little/no exercise)" },
  { value: 1.375, label: "Lightly active (1-3 days/week)" },
  { value: 1.55, label: "Moderately active (3-5 days/week)" },
  { value: 1.725, label: "Very active (6-7 days/week)" },
  { value: 1.9, label: "Extremely active (physical job + training)" },
];

/** Mifflin-St Jeor BMR. Takes weight in lbs and height in inches for input convenience, converts internally. */
export function calculateBMR(weightLbs: number, heightIn: number, ageYears: number, sex: Sex): number {
  const weightKg = weightLbs * 0.453592;
  const heightCm = heightIn * 2.54;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return sex === "male" ? base + 5 : base - 161;
}

export function calculateTDEE(bmr: number, activityMultiplier: number): number {
  return Math.round(bmr * activityMultiplier);
}
