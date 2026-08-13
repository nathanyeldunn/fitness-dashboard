import { db } from "./database";
import type { SupplementLogRecord, SupplementRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function getSupplements(): Promise<SupplementRecord[]> {
  return db.supplements.orderBy("order").toArray();
}

export async function addSupplement(name: string): Promise<string> {
  const id = makeId("supplement");
  const count = await db.supplements.count();
  await db.supplements.add({ id, name, order: count });
  return id;
}

export async function renameSupplement(id: string, name: string): Promise<void> {
  await db.supplements.update(id, { name });
}

export async function deleteSupplement(id: string): Promise<void> {
  await db.supplements.delete(id);
}

export async function getSupplementLog(loggedDate: string): Promise<SupplementLogRecord | undefined> {
  return db.supplementLogs.get(loggedDate);
}

export async function getSupplementLogsInRange(startISO: string, endISO: string): Promise<SupplementLogRecord[]> {
  return db.supplementLogs.where("id").between(startISO, endISO, true, true).toArray();
}

/** Logs the day as fully compliant — no items skipped. */
export async function logSupplementsFullyTaken(loggedDate: string): Promise<void> {
  await db.supplementLogs.put({ id: loggedDate, loggedDate, skippedSupplementNames: [], loggedAt: new Date().toISOString() });
}

/** Logs the day with specific items skipped (possibly all of them, possibly none). */
export async function logSupplementsWithSkips(loggedDate: string, skippedSupplementNames: string[]): Promise<void> {
  await db.supplementLogs.put({ id: loggedDate, loggedDate, skippedSupplementNames, loggedAt: new Date().toISOString() });
}

/** Clears today's log entirely, back to "not logged yet" rather than any taken/skipped state. */
export async function clearSupplementLog(loggedDate: string): Promise<void> {
  await db.supplementLogs.delete(loggedDate);
}
