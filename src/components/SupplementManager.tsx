import { useEffect, useState } from "react";
import type { SupplementRecord } from "../lib/db/schema";
import { addSupplement, deleteSupplement, getSupplements, renameSupplement } from "../lib/db/supplements";

/**
 * Add/rename/delete which supplements exist — relocated here from
 * DailyCheckIn (ROLLOUT-PLAN.md Phase 5). The daily yes/no toggle and
 * expandable pre-checked checklist stay on the day view; only this CRUD
 * moved.
 */
export function SupplementManager() {
  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [newName, setNewName] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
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
    await addSupplement(trimmed);
    setNewName("");
    await refresh();
  }

  function startEditSupplement(s: SupplementRecord) {
    setEditingId(s.id);
    setEditName(s.name);
  }

  async function handleSaveRename() {
    const trimmed = editName.trim();
    if (!trimmed || !editingId) return;
    await renameSupplement(editingId, trimmed);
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
                <button type="button" onClick={() => void handleSaveRename()}>
                  Save
                </button>
                <button type="button" className="link-button" onClick={() => setEditingId(null)}>
                  Cancel
                </button>
              </>
            ) : (
              <>
                <span>{s.name}</span>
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
