import { db } from "./database";
import type { WaterLogEntryRecord } from "./schema";

export async function logWater(loggedDate: string, ounces: number): Promise<void> {
  await db.waterLogEntries.put({ id: loggedDate, loggedDate, ounces, loggedAt: new Date().toISOString() });
}

/** Adds `ounces` to the day's running total. */
export async function addWater(loggedDate: string, ounces: number): Promise<void> {
  const existing = await db.waterLogEntries.get(loggedDate);
  await db.waterLogEntries.put({
    id: loggedDate,
    loggedDate,
    ounces: (existing?.ounces ?? 0) + ounces,
    loggedAt: new Date().toISOString(),
  });
}

export async function getWaterEntry(loggedDate: string): Promise<WaterLogEntryRecord | undefined> {
  return db.waterLogEntries.get(loggedDate);
}

export async function deleteWaterEntry(loggedDate: string): Promise<void> {
  await db.waterLogEntries.delete(loggedDate);
}

export async function getWaterEntriesInRange(startISO: string, endISO: string): Promise<WaterLogEntryRecord[]> {
  return db.waterLogEntries.where("id").between(startISO, endISO, true, true).toArray();
}
