import { db } from "./database";

/** Tables that are rebuildable caches — left out so backup files stay small. */
const EXCLUDED_TABLES = new Set(["usdaFoods"]);

const FORMAT = "fitness-dashboard-backup";
const LAST_BACKUP_KEY = "fitness-dashboard:lastBackupAt";

export interface BackupFile {
  format: typeof FORMAT;
  /** Dexie schema version the data was exported from (db.verno). */
  schemaVersion: number;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

export async function createBackup(): Promise<BackupFile> {
  const tables: Record<string, unknown[]> = {};
  await db.transaction("r", db.tables, async () => {
    for (const table of db.tables) {
      if (EXCLUDED_TABLES.has(table.name)) continue;
      tables[table.name] = await table.toArray();
    }
  });
  return { format: FORMAT, schemaVersion: db.verno, exportedAt: new Date().toISOString(), tables };
}

export function backupFileName(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `fitness-dashboard-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}

/** Hands the backup to the user: share sheet on iOS (save to Files/iCloud), plain download elsewhere. */
export async function saveBackupFile(): Promise<void> {
  const backup = await createBackup();
  const file = new File([JSON.stringify(backup)], backupFileName(), { type: "application/json" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      markBackedUp();
      return;
    } catch (err) {
      // User dismissed the share sheet — not a backup, don't record it.
      if (err instanceof DOMException && err.name === "AbortError") return;
      // Any other share failure: fall through to a plain download.
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  markBackedUp();
}

export interface BackupPreview {
  backup: BackupFile;
  exportedAt: string;
  counts: { table: string; rows: number }[];
}

/** Parses and validates a chosen file without touching the database. Throws a user-readable Error if unusable. */
export async function readBackupFile(file: File): Promise<BackupPreview> {
  let data: unknown;
  try {
    data = JSON.parse(await file.text());
  } catch {
    throw new Error("That file isn't a valid backup (couldn't read it).");
  }
  const b = data as Partial<BackupFile> | null;
  if (!b || b.format !== FORMAT || typeof b.tables !== "object" || b.tables === null || typeof b.schemaVersion !== "number") {
    throw new Error("That file isn't a Fitness Dashboard backup.");
  }
  if (b.schemaVersion > db.verno) {
    throw new Error("This backup is from a newer version of the app. Update the app first, then restore.");
  }
  const known = new Set(db.tables.map((t) => t.name));
  const counts = Object.entries(b.tables)
    .filter(([name, rows]) => known.has(name) && Array.isArray(rows))
    .map(([table, rows]) => ({ table, rows: (rows as unknown[]).length }));
  return { backup: b as BackupFile, exportedAt: b.exportedAt ?? "", counts };
}

/**
 * Replaces everything in the app with the backup's contents. Runs in a single
 * transaction, so a failure part-way leaves the existing data untouched.
 */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const tables = db.tables.filter((t) => !EXCLUDED_TABLES.has(t.name));
  await db.transaction("rw", tables, async () => {
    for (const table of tables) {
      await table.clear();
      const rows = backup.tables[table.name];
      if (Array.isArray(rows) && rows.length > 0) await table.bulkPut(rows);
    }
  });
}

export function getLastBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

function markBackedUp() {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString());
  } catch {
    // Storage unavailable — the "last backed up" label just won't update.
  }
}
