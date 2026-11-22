import type { ExerciseSetType } from "./db/schema";

/**
 * Placeholder text for the two performed-set inputs, per set type. "weightReps"
 * is plain weight × reps; "timed" logs an optional added weight and a duration;
 * "assisted" logs the assistance load (band/machine) and reps.
 */
export function setTypePlaceholders(setType: ExerciseSetType): { weight: string; reps: string } {
  if (setType === "timed") return { weight: "added weight (optional)", reps: "seconds" };
  if (setType === "assisted") return { weight: "assist weight", reps: "reps" };
  if (setType === "repsOnly") return { weight: "", reps: "reps" };
  return { weight: "weight", reps: "reps" };
}

export const SET_TYPE_OPTIONS: { value: ExerciseSetType; label: string }[] = [
  { value: "weightReps", label: "Weight × reps" },
  { value: "timed", label: "Timed hold" },
  { value: "assisted", label: "Assisted" },
  { value: "repsOnly", label: "Reps only" },
];

/** Reps-only exercises (crunches, sit-ups) have no weight column at all. */
export function hasWeightColumn(setType: ExerciseSetType): boolean {
  return setType !== "repsOnly";
}
