import { useEffect, useState } from "react";
import type { SupplementRecord } from "../lib/db/schema";
import { addSupplement, deleteSupplement, getSupplements, updateSupplement } from "../lib/db/supplements";

/**
 * Add/edit/delete the reusable supplement list — this app's "recipe manager"
 * equivalent for supplements. Each item's doseLabel (e.g. "5g", "2 capsules")
 * is what gets snapshotted onto a log entry when quick-added from the day
 * view's Supplements row; logging itself happens there, not here.
 */
export function SupplementManager() {
  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [newName, setNewName] = useState("");
  const [newDose, setNewDose] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDose, setEditDose] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  async function refresh() {
    setSupplements(await getSupplements());
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleAddSupplement() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    await addSupplement(trimmed, newDose.trim());
    setNewName("");
    setNewDose("");
    await refresh();
  }

  function startEditSupplement(s: SupplementRecord) {
    setEditingId(s.id);
    setEditName(s.name);
    setEditDose(s.doseLabel);
  }

  async function handleSaveEdit() {
    const trimmed = editName.trim();
    if (!trimmed || !editingId) return;
    await updateSupplement(editingId, trimmed, editDose.trim());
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
      <ul className="supplement-manager__list">
        {supplements.map((s) => (
          <li key={s.id} className="recipe-row">
            {editingId === s.id ? (
              <>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} />
                <input value={editDose} onChange={(e) => setEditDose(e.target.value)} placeholder="Dose (optional)" />
                <button type="button" onClick={() => void handleSaveEdit()}>
                  Save
                </button>
                <button type="button" className="link-button" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span>
                  {s.name}
                  {s.doseLabel && <span className="muted"> · {s.doseLabel}</span>}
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
