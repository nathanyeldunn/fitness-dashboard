import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { deletePlan } from "../lib/db/importPlan";
import type { PlanRecord, PlanScheduleRecord } from "../lib/db/schema";
import { getPlanSchedules, schedulePlan, unschedulePlan } from "../lib/db/calendar";
import { PlanStartingMaxes } from "./PlanStartingMaxes";

export function ManageImportedPlans() {
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [schedules, setSchedules] = useState<PlanScheduleRecord[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmUnschedule, setConfirmUnschedule] = useState<string | null>(null);

  const [schedulingPlanId, setSchedulingPlanId] = useState<string | null>(null);
  const [isScheduling, setIsScheduling] = useState(false);

  async function refresh() {
    const [p, s] = await Promise.all([db.plans.orderBy("importedAt").reverse().toArray(), getPlanSchedules()]);
    setPlans(p);
    setSchedules(s);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleDelete(planId: string) {
    await deletePlan(planId);
    setConfirmDelete(null);
    await refresh();
  }

  function startScheduling(planId: string) {
    setSchedulingPlanId(planId);
  }

  async function handleSchedule() {
    if (!schedulingPlanId || isScheduling) return;
    setIsScheduling(true);
    try {
      await schedulePlan(schedulingPlanId);
      setSchedulingPlanId(null);
      await refresh();
    } finally {
      setIsScheduling(false);
    }
  }

  async function handleUnschedule(planScheduleId: string) {
    await unschedulePlan(planScheduleId);
    setConfirmUnschedule(null);
    await refresh();
  }

  if (plans.length === 0) return null;

  return (
    <div className="calendar-view__panel">
      <h4>Plans</h4>
      {plans.map((p) => {
        const schedule = schedules.find((s) => s.planId === p.id);
        return (
          <div key={p.id}>
            <div className="scheduled-plan-row">
              <span>
                <strong>{p.name}</strong>{" "}
                <span className="muted">
                  · {p.sourceFileName === "Custom plan" ? "custom" : "imported"} {new Date(p.importedAt).toLocaleDateString()}
                </span>
              </span>

              {schedule ? (
                <span className="muted">· in your workout queue</span>
              ) : (
                schedulingPlanId !== p.id && (
                  <button type="button" className="link-button" onClick={() => startScheduling(p.id)}>
                    Add to workout queue
                  </button>
                )
              )}

              {schedule &&
                (confirmUnschedule === schedule.id ? (
                  <span className="scheduled-plan-row__confirm">
                    Remove from the queue? Completed days, logged sets and training maxes are kept.
                    <button type="button" className="destructive" onClick={() => void handleUnschedule(schedule.id)}>
                      Confirm
                    </button>
                    <button type="button" className="link-button" onClick={() => setConfirmUnschedule(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link-button" onClick={() => setConfirmUnschedule(schedule.id)}>
                    Remove from queue
                  </button>
                ))}

              {confirmDelete === p.id ? (
                <span className="scheduled-plan-row__confirm">
                  Delete permanently? Removes it from the queue and deletes its logged workout history.
                  Training-max history is kept.
                  <button type="button" className="destructive" onClick={() => void handleDelete(p.id)}>
                    Confirm
                  </button>
                  <button type="button" className="link-button" onClick={() => setConfirmDelete(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" className="link-button" onClick={() => setConfirmDelete(p.id)}>
                  Delete
                </button>
              )}
            </div>

            {schedulingPlanId === p.id && (
              <div className="calendar-view__panel">
                <PlanStartingMaxes planId={p.id} />
                <button
                  type="button"
                  className="primary"
                  onClick={() => void handleSchedule()}
                  disabled={isScheduling}
                >
                  {isScheduling ? "Adding…" : "Add to queue"}
                </button>
                <button type="button" className="link-button" onClick={() => setSchedulingPlanId(null)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
