import { db } from "./database";
import type { SupplementLogEntryRecord, SupplementRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function getSupplements(): Promise<SupplementRecord[]> {
  return db.supplements.orderBy("order").toArray();
}

export async function addSupplement(name: string, doseLabel: string): Promise<string> {
  const id = makeId("supplement");
  const count = await db.supplements.count();
  await db.supplements.add({ id, name, doseLabel, order: count });
  return id;
}

export async function updateSupplement(id: string, name: string, doseLabel: string): Promise<void> {
  await db.supplements.update(id, { name, doseLabel });
}

export async function deleteSupplement(id: string): Promise<void> {
  await db.supplements.delete(id);
}

/** Saves a brand-new supplement to the reusable list and immediately logs it for the given date in one step — the "type it once" path for a supplement you're taking for the first time. */
export async function addAndLogSupplement(name: string, doseLabel: string, loggedDate: string): Promise<void> {
  const id = await addSupplement(name, doseLabel);
  await logSupplement({ id, name, doseLabel }, loggedDate);
}

/** Logs a saved supplement's current name/dose onto a new entry — later edits to the saved item won't change this. */
export async function logSupplement(
  supplement: Pick<SupplementRecord, "id" | "name" | "doseLabel">,
  loggedDate: string,
): Promise<void> {
  const entry: SupplementLogEntryRecord = {
    id: makeId("supplementlog"),
    supplementId: supplement.id,
    name: supplement.name,
    doseLabel: supplement.doseLabel,
    loggedDate,
    loggedAt: new Date().toISOString(),
  };
  await db.supplementLogEntries.add(entry);
}

/** Logs a one-off dose without saving it to the reusable supplement list. */
export async function logQuickSupplement(name: string, doseLabel: string, loggedDate: string): Promise<void> {
  const entry: SupplementLogEntryRecord = {
    id: makeId("supplementlog"),
    supplementId: null,
    name,
    doseLabel,
    loggedDate,
    loggedAt: new Date().toISOString(),
  };
  await db.supplementLogEntries.add(entry);
}

export async function deleteSupplementLogEntry(entryId: string): Promise<void> {
  await db.supplementLogEntries.delete(entryId);
}

export async function getSupplementLogEntriesForDate(loggedDate: string): Promise<SupplementLogEntryRecord[]> {
  return db.supplementLogEntries.where("loggedDate").equals(loggedDate).sortBy("loggedAt");
}

export async function getSupplementLogEntriesInRange(startISO: string, endISO: string): Promise<SupplementLogEntryRecord[]> {
  return db.supplementLogEntries.where("loggedDate").between(startISO, endISO, true, true).toArray();
}
