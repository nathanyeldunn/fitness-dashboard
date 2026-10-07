import { db } from "./database";
import type { MicroAmounts } from "../micronutrients";
import type { SupplementLogEntryRecord, SupplementRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export async function getSupplements(): Promise<SupplementRecord[]> {
  return db.supplements.orderBy("order").toArray();
}

function nonEmpty(micros: MicroAmounts | undefined): MicroAmounts | undefined {
  return micros && Object.keys(micros).length > 0 ? micros : undefined;
}

export async function addSupplement(name: string, doseLabel: string, micros?: MicroAmounts): Promise<string> {
  const id = makeId("supplement");
  const count = await db.supplements.count();
  await db.supplements.add({ id, name, doseLabel, order: count, ...(nonEmpty(micros) ? { micros } : {}) });
  return id;
}

export async function updateSupplement(id: string, name: string, doseLabel: string, micros?: MicroAmounts): Promise<void> {
  // An explicit undefined makes Dexie drop the property, so clearing every nutrient really clears it.
  await db.supplements.update(id, { name, doseLabel, micros: nonEmpty(micros) });
}

export async function countPastSupplementLogs(supplementId: string): Promise<number> {
  return db.supplementLogEntries.where("supplementId").equals(supplementId).count();
}

/** Re-snapshots the supplement's current micros onto every past log entry that came from it. Returns how many entries were updated. */
export async function applySupplementMicrosToPastLogs(supplementId: string): Promise<number> {
  const supplement = await db.supplements.get(supplementId);
  if (!supplement) return 0;
  return db.supplementLogEntries
    .where("supplementId")
    .equals(supplementId)
    .modify({ micros: nonEmpty(supplement.micros) });
}

export async function deleteSupplement(id: string): Promise<void> {
  await db.supplements.delete(id);
}

/** Saves a brand-new supplement to the reusable list and immediately logs it for the given date in one step — the "type it once" path for a supplement you're taking for the first time. */
export async function addAndLogSupplement(
  name: string,
  doseLabel: string,
  loggedDate: string,
  micros?: MicroAmounts,
): Promise<void> {
  const id = await addSupplement(name, doseLabel, micros);
  await logSupplement({ id, name, doseLabel, micros: nonEmpty(micros) }, loggedDate);
}

/** Logs a saved supplement's current name/dose onto a new entry — later edits to the saved item won't change this. */
export async function logSupplement(
  supplement: Pick<SupplementRecord, "id" | "name" | "doseLabel" | "micros">,
  loggedDate: string,
): Promise<void> {
  const entry: SupplementLogEntryRecord = {
    id: makeId("supplementlog"),
    supplementId: supplement.id,
    name: supplement.name,
    doseLabel: supplement.doseLabel,
    ...(nonEmpty(supplement.micros) ? { micros: supplement.micros } : {}),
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
