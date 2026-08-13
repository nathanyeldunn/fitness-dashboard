import { addDaysISO } from "../dateUtils";
import { db } from "./database";
import type { BodyWeightEntryRecord } from "./schema";

export async function logBodyWeight(loggedDate: string, weightLbs: number): Promise<void> {
  await db.bodyWeightEntries.put({ id: loggedDate, loggedDate, weightLbs, loggedAt: new Date().toISOString() });
}

export async function getBodyWeightEntry(loggedDate: string): Promise<BodyWeightEntryRecord | undefined> {
  return db.bodyWeightEntries.get(loggedDate);
}

export async function deleteBodyWeightEntry(loggedDate: string): Promise<void> {
  await db.bodyWeightEntries.delete(loggedDate);
}

export async function getBodyWeightEntriesInRange(startISO: string, endISO: string): Promise<BodyWeightEntryRecord[]> {
  return db.bodyWeightEntries.where("id").between(startISO, endISO, true, true).toArray();
}

/** Full logged history, oldest first — used by the Data Dashboard's bodyweight line. */
export async function getAllBodyWeightEntries(): Promise<BodyWeightEntryRecord[]> {
  return db.bodyWeightEntries.orderBy("id").toArray();
}

export interface RollingAverage {
  averageLbs: number;
  daysCounted: number;
}

/**
 * Averages only the days within the trailing window that actually have a
 * logged entry — a missed day is simply excluded, never treated as 0 or
 * interpolated. Returns null if nothing was logged in the window at all.
 */
export async function getRollingAverage(asOfDate: string, windowDays = 7): Promise<RollingAverage | null> {
  const startDate = addDaysISO(asOfDate, -(windowDays - 1));
  const entries = await getBodyWeightEntriesInRange(startDate, asOfDate);
  if (entries.length === 0) return null;
  const sum = entries.reduce((total, e) => total + e.weightLbs, 0);
  return { averageLbs: Math.round((sum / entries.length) * 10) / 10, daysCounted: entries.length };
}
