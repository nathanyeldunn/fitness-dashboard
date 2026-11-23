import { db } from "./database";
import type { RecoveryEntryRecord, RecoveryKind } from "./schema";

const idOf = (loggedDate: string, kind: RecoveryKind) => `${loggedDate}:${kind}`;

/** Adds a session's minutes to the day's running total for that modality. */
export async function addRecoveryMinutes(loggedDate: string, kind: RecoveryKind, minutes: number): Promise<void> {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const id = idOf(loggedDate, kind);
  const existing = await db.recoveryEntries.get(id);
  await db.recoveryEntries.put({ id, loggedDate, kind, minutes: (existing?.minutes ?? 0) + minutes, loggedAt: new Date().toISOString() });
}

/** Sets the day's total exactly (the "fix the total" path). Zero or less removes the entry. */
export async function setRecoveryMinutes(loggedDate: string, kind: RecoveryKind, minutes: number): Promise<void> {
  const id = idOf(loggedDate, kind);
  if (!Number.isFinite(minutes) || minutes <= 0) {
    await db.recoveryEntries.delete(id);
    return;
  }
  await db.recoveryEntries.put({ id, loggedDate, kind, minutes, loggedAt: new Date().toISOString() });
}

export async function getRecoveryEntriesInRange(startISO: string, endISO: string): Promise<RecoveryEntryRecord[]> {
  return db.recoveryEntries.where("loggedDate").between(startISO, endISO, true, true).toArray();
}

/** True once the modality has at least one entry ever; before that it counts as "not adopted" (missing) rather than zero in the score. */
export async function hasEverLogged(kind: RecoveryKind): Promise<boolean> {
  return (await db.recoveryEntries.where("kind").equals(kind).count()) > 0;
}
