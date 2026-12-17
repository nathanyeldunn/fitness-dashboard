/** One cardio or sauna day against its goal. `adopted` is false until it has ever been logged. */
export interface RecoveryPart {
  minutes: number;
  goalMinutes: number;
  adopted: boolean;
}

/**
 * A day's recovery out of 100: 60% the night's sleep score, 20% cardio and 20%
 * sauna against their daily goals (capped). Parts never logged are dropped and
 * the rest rescaled. Null without a logged night.
 */
export function recoveryScore(sleep: number | null, cardio: RecoveryPart, sauna: RecoveryPart): number | null {
  if (sleep === null) return null;
  let total = sleep * 60;
  let weight = 60;
  for (const part of [cardio, sauna]) {
    if (!part.adopted || part.goalMinutes <= 0) continue;
    total += Math.min(1, part.minutes / part.goalMinutes) * 100 * 20;
    weight += 20;
  }
  return Math.round(total / weight);
}

/** Mean of the values that exist, rounded; null when none do. */
export function mean(values: (number | null)[]): number | null {
  const known = values.filter((v): v is number => v !== null);
  return known.length === 0 ? null : Math.round(known.reduce((a, b) => a + b, 0) / known.length);
}
