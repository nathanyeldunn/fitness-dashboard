import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { deletePlan } from "../lib/db/importPlan";
import type { PlanRecord } from "../lib/db/schema";

export function ManageImportedPlans() {
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  async function refresh() {
    setPlans(await db.plans.orderBy("importedAt").reverse().toArray());
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleDelete(planId: string) {
    await deletePlan(planId);
    setConfirmRemove(null);
    await refresh();
  }

  if (plans.length === 0) return null;

  return (
    <div className="calendar-view__panel">
      <h4>Imported plans</h4>
      {plans.map((p) => (
        <div className="scheduled-plan-row" key={p.id}>
          <span>
            <strong>{p.name}</strong>{" "}
            <span className="muted">· imported {new Date(p.importedAt).toLocaleDateString()}</span>
          </span>
          {confirmRemove === p.id ? (
            <span className="scheduled-plan-row__confirm">
              Delete permanently? Removes it from the calendar and deletes its logged workout history. Training-max
              history is kept.
              <button type="button" className="destructive" onClick={() => void handleDelete(p.id)}>
                Confirm
              </button>
              <button type="button" className="link-button" onClick={() => setConfirmRemove(null)}>
                Cancel
              </button>
            </span>
          ) : (
            <button type="button" className="link-button" onClick={() => setConfirmRemove(p.id)}>
              Delete
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
