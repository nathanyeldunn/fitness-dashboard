import { db } from "./database";
import type { SleepEntryRecord } from "./schema";

export const MIN_SLEEP_MIN = 60;
export const MAX_SLEEP_MIN = 16 * 60;

/** Minutes from "HH:MM" bed time to "HH:MM" wake time; a wake time not after bed time means the night crossed midnight. Null for malformed input. */
export function sleepDurationMin(bedTime: string, wakeTime: string): number | null {
  const parse = (t: string) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!m) return null;
    const h = Number(m[1]);
    const mi = Number(m[2]);
    return h > 23 || mi > 59 ? null : h * 60 + mi;
  };
  const bed = parse(bedTime);
  const wake = parse(wakeTime);
  if (bed === null || wake === null) return null;
  return wake > bed ? wake - bed : wake + 24 * 60 - bed;
}

/** Saves a night under its wake date. Returns an error message for an implausible duration or rating, else null. */
export async function logSleep(wakeDate: string, bedTime: string, wakeTime: string, rested: number | null): Promise<string | null> {
  const durationMin = sleepDurationMin(bedTime, wakeTime);
  if (durationMin === null) return "Enter bed and wake times.";
  if (durationMin < MIN_SLEEP_MIN || durationMin > MAX_SLEEP_MIN) return "Sleep must be between 1 and 16 hours.";
  if (rested !== null && (!Number.isInteger(rested) || rested < 1 || rested > 10)) return "Rested feeling is 1 to 10.";
  await db.sleepEntries.put({ id: wakeDate, wakeDate, bedTime, wakeTime, durationMin, rested, loggedAt: new Date().toISOString() });
  return null;
}

export async function getSleepEntry(wakeDate: string): Promise<SleepEntryRecord | undefined> {
  return db.sleepEntries.get(wakeDate);
}

export async function deleteSleepEntry(wakeDate: string): Promise<void> {
  await db.sleepEntries.delete(wakeDate);
}

export async function getSleepEntriesInRange(startISO: string, endISO: string): Promise<SleepEntryRecord[]> {
  return db.sleepEntries.where("id").between(startISO, endISO, true, true).toArray();
}
