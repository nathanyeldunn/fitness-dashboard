import { useEffect, useState } from "react";
import type { SupplementRecord } from "../lib/db/schema";
import {
  addSupplement,
  applySupplementMicrosToPastLogs,
  countPastSupplementLogs,
  deleteSupplement,
  getSupplements,
  updateSupplement,
} from "../lib/db/supplements";
import { MANUAL_MICRO_DEFS, type MicroAmounts } from "../lib/micronutrients";
import { MicroAmountsEditor } from "./MicroAmountsEditor";

function describeMicros(micros: MicroAmounts | undefined): string {
  if (!micros) return "";
  return MANUAL_MICRO_DEFS.filter((d) => micros[d.key] !== undefined)
    .map((d) => `${d.label} ${Math.round((micros[d.key] as number) * 100) / 100} ${d.unit}`)
    .join(", ");
}

/**
 * Add/edit/delete the reusable supplement list — this app's "recipe manager"
 * equivalent for supplements. Each item's doseLabel (e.g. "5g", "2 capsules")
 * is what gets snapshotted onto a log entry when quick-added from the day
 * view's Supplements row; logging itself happens there, not here. Each item can
 * also list what one dose contains (from the label), which is snapshotted onto
 * log entries and counted toward the day's micronutrients.
 */
interface ManagerProps {
  /** Called after any add/edit/delete, so a parent showing the saved list can refetch. */
  onChanged?: () => void;
}

export function SupplementManager({ onChanged }: ManagerProps) {
  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [newName, setNewName] = useState("");
  const [newDose, setNewDose] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDose, setEditDose] = useState("");
  const [newMicros, setNewMicros] = useState<MicroAmounts>({});
  const [showNewMicros, setShowNewMicros] = useState(false);
  const [newEditorKey, setNewEditorKey] = useState(0);
  const [editMicros, setEditMicros] = useState<MicroAmounts>({});
  const [pastLogCount, setPastLogCount] = useState(0);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function refresh() {
    setSupplements(await getSupplements());
    onChanged?.();
  }

  useEffect(() => {
    void getSupplements().then(setSupplements);
  }, []);

  async function handleAddSupplement() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await addSupplement(trimmed, newDose.trim(), newMicros);
    setNewName("");
    setNewDose("");
    setNewMicros({});
    setShowNewMicros(false);
    setNewEditorKey((k) => k + 1);
    await refresh();
  }

  function startEditSupplement(s: SupplementRecord) {
    setEditingId(s.id);
    setEditName(s.name);
    setEditDose(s.doseLabel);
    setEditMicros(s.micros ?? {});
    void countPastSupplementLogs(s.id).then(setPastLogCount);
  }

  async function handleSaveEdit(applyToPast: boolean) {
    const trimmed = editName.trim();
    if (!trimmed || !editingId) return;
    await updateSupplement(editingId, trimmed, editDose.trim(), editMicros);
    if (applyToPast) await applySupplementMicrosToPastLogs(editingId);
    setEditingId(null);
    await refresh();
  }

  async function handleDeleteSupplement(id: string) {
    await deleteSupplement(id);
    setConfirmDeleteId(null);
    await refresh();
  }

  return (
    <div className="supplement-manager">
      {supplements.length === 0 && <p className="muted">No supplements added yet.</p>}
      <div className="supplement-manager__add">
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Creatine" />
        <input value={newDose} onChange={(e) => setNewDose(e.target.value)} placeholder="e.g. 5g (optional)" />
        <button type="button" onClick={() => void handleAddSupplement()} disabled={!newName.trim()}>
          Add
        </button>
      </div>
      <button type="button" className="link-button" onClick={() => setShowNewMicros((v) => !v)}>
        {showNewMicros ? "Hide nutrients" : "+ Nutrients in one dose (optional)"}
      </button>
      {showNewMicros && <MicroAmountsEditor key={newEditorKey} value={newMicros} onChange={setNewMicros} />}
      <ul className="supplement-manager__list">
        {supplements.map((s) => (
          <li key={s.id} className="recipe-row">
            {editingId === s.id ? (
              <>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} />
                <input value={editDose} onChange={(e) => setEditDose(e.target.value)} placeholder="Dose (optional)" />
                <p className="muted">Nutrients in one dose</p>
                <MicroAmountsEditor key={editingId} value={editMicros} onChange={setEditMicros} />
                <button type="button" onClick={() => void handleSaveEdit(false)}>
                  Save
                </button>
                {pastLogCount > 0 && (
                  <button type="button" onClick={() => void handleSaveEdit(true)}>
                    Save &amp; update {pastLogCount} past {pastLogCount === 1 ? "entry" : "entries"}
                  </button>
                )}
                <button type="button" className="link-button" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span>
                  {s.name}
                  {s.doseLabel && <span className="muted"> · {s.doseLabel}</span>}
                  {describeMicros(s.micros) && <span className="muted"> · {describeMicros(s.micros)}</span>}
                </span>
                <div className="recipe-row__actions">
                  <button type="button" className="link-button" onClick={() => startEditSupplement(s)}>
                    Edit
                  </button>
                  {confirmDeleteId === s.id ? (
                    <span className="scheduled-plan-row__confirm">
                      Delete?
                      <button type="button" className="destructive" onClick={() => void handleDeleteSupplement(s.id)}>
                        Confirm
                      </button>
                      <button type="button" className="link-button" onClick={() => setConfirmDeleteId(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="link-button" onClick={() => setConfirmDeleteId(s.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
