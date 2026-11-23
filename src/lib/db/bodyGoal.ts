import { db } from "./database";
import type { BodyGoalHistoryRecord, BodyGoalMode } from "./schema";

export const DEFAULT_PERCENT: Record<BodyGoalMode, number> = { bulk: 10, recomp: 0, cut: -10 };

/** Mode in effect on a date: the latest history row starting on or before it. Null before any mode was set. */
export function modeAsOf(history: BodyGoalHistoryRecord[], date: string): BodyGoalHistoryRecord | null {
  let best: BodyGoalHistoryRecord | null = null;
  for (const h of history) if (h.id <= date && (best === null || h.id > best.id)) best = h;
  return best;
}

export async function getBodyGoalHistory(): Promise<BodyGoalHistoryRecord[]> {
  return db.bodyGoalHistory.orderBy("id").toArray();
}

/** Starts a mode on `startDate` (same date again replaces it). Percent is clamped to the mode's range: bulk 5-15, cut -15 to -5, recomp 0. */
export async function setBodyGoal(startDate: string, mode: BodyGoalMode, percent?: number): Promise<void> {
  const raw = percent ?? DEFAULT_PERCENT[mode];
  const p = mode === "recomp" ? 0 : mode === "bulk" ? Math.min(15, Math.max(5, raw)) : Math.max(-15, Math.min(-5, raw));
  await db.bodyGoalHistory.put({ id: startDate, mode, percent: p, createdAt: new Date().toISOString() });
}
