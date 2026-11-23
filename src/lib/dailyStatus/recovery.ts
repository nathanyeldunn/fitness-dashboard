import type { ModalityInput, RecoveryInput } from "./types";

/** Weekly score for one modality: sum of per-day credit (minutes / goal, max 1 each) over the target day count, max 100. Null until the modality has ever been logged. */
export function modalityScore(m: ModalityInput): number | null {
  if (!m.adopted) return null;
  if (!(m.minutesGoal > 0) || !(m.daysGoal > 0)) return null;
  const credit = m.minutesByDay.slice(-7).reduce((sum, mins) => sum + Math.min(1, Math.max(0, mins) / m.minutesGoal), 0);
  return Math.min(1, credit / m.daysGoal) * 100;
}

/** Average of whichever modalities are adopted; missing only when neither is. */
export function recoveryScore(r: RecoveryInput): number | null {
  const parts = [modalityScore(r.cardio), modalityScore(r.sauna)].filter((x): x is number => x !== null);
  if (parts.length === 0) return null;
  return parts.reduce((a, b) => a + b, 0) / parts.length;
}
