import { useRef, useState } from "react";
import { getLastBackupAt, readBackupFile, restoreBackup, saveBackupFile, type BackupPreview } from "../lib/db/backup";

function formatWhen(iso: string | null): string {
  if (!iso) return "never";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "never" : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/** Manual export/import of the whole local database as one JSON file. */
export function BackupSettings() {
  const [lastBackup, setLastBackup] = useState(getLastBackupAt());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function handleBackup() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await saveBackupFile();
      setLastBackup(getLastBackupAt());
      setMessage("Backup created. Keep the file somewhere safe, like iCloud Drive.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backup failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFileChosen(file: File | undefined) {
    setError(null);
    setMessage(null);
    setPreview(null);
    if (!file) return;
    try {
      setPreview(await readBackupFile(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that file.");
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  async function handleRestore() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      await restoreBackup(preview.backup);
      setPreview(null);
      setMessage("Restore complete. Reloading…");
      setTimeout(() => window.location.reload(), 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed. Your existing data was not changed.");
    } finally {
      setBusy(false);
    }
  }

  const totalRows = preview?.counts.reduce((sum, c) => sum + c.rows, 0) ?? 0;

  return (
    <div className="goals-view__edit">
      <p>
        Your data lives only on this device. A backup file contains all of it: workouts, logs, recipes, weight, and
        settings. Last backed up: <strong>{formatWhen(lastBackup)}</strong>
      </p>
      <button type="button" disabled={busy} onClick={() => void handleBackup()}>
        Back up now
      </button>

      <hr />

      <p>Restoring replaces everything currently in the app with the contents of a backup file.</p>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => void handleFileChosen(e.target.files?.[0])}
      />
      <button type="button" disabled={busy} onClick={() => fileInput.current?.click()}>
        Restore from backup…
      </button>

      {preview && (
        <div role="alertdialog" aria-label="Confirm restore">
          <p>
            Backup from <strong>{formatWhen(preview.exportedAt)}</strong> ({totalRows} records). Restoring will{" "}
            <strong>erase everything currently in the app</strong> and replace it with this backup.
          </p>
          <button type="button" disabled={busy} onClick={() => void handleRestore()}>
            Replace my data
          </button>{" "}
          <button type="button" disabled={busy} onClick={() => setPreview(null)}>
            Cancel
          </button>
        </div>
      )}

      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
