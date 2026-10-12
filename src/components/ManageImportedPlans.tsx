import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { deletePlan } from "../lib/db/importPlan";
import type { PlanRecord, PlanScheduleRecord } from "../lib/db/schema";
import {
  computeScheduleEndDate,
  findOverlappingSchedules,
  getPlanSchedules,
  schedulePlan,
  unschedulePlan,
  type ScheduleOverlap,
} from "../lib/db/calendar";
import { PlanStartingMaxes } from "./PlanStartingMaxes";
import { WeekdayPicker } from "./WeekdayPicker";
import { WEEKDAY_LABELS } from "../lib/weekdays";

function formatDateLong(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function ManageImportedPlans() {
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [schedules, setSchedules] = useState<PlanScheduleRecord[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [confirmUnschedule, setConfirmUnschedule] = useState<string | null>(null);

  const [schedulingPlanId, setSchedulingPlanId] = useState<string | null>(null);
  const [pickStartDate, setPickStartDate] = useState("");
  const [pickRestWeekdays, setPickRestWeekdays] = useState<number[]>([]);
  const [pickOverlaps, setPickOverlaps] = useState<ScheduleOverlap[]>([]);
  const [isScheduling, setIsScheduling] = useState(false);

  async function refresh() {
    const [p, s] = await Promise.all([db.plans.orderBy("importedAt").reverse().toArray(), getPlanSchedules()]);
    setPlans(p);
    setSchedules(s);
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!schedulingPlanId || !pickStartDate) {
      setPickOverlaps([]);
      return;
    }
    let cancelled = false;
    void computeScheduleEndDate(schedulingPlanId, pickStartDate).then(async (endDate) => {
      const overlaps = await findOverlappingSchedules(pickStartDate, endDate);
      if (!cancelled) setPickOverlaps(overlaps);
    });
    return () => {
      cancelled = true;
    };
  }, [schedulingPlanId, pickStartDate]);

  async function handleDelete(planId: string) {
    await deletePlan(planId);
    setConfirmDelete(null);
    await refresh();
  }

  function startScheduling(planId: string) {
    setSchedulingPlanId(planId);
    setPickStartDate("");
    setPickRestWeekdays([]);
    setPickOverlaps([]);
  }

  async function handleSchedule() {
    if (!schedulingPlanId || !pickStartDate || isScheduling) return;
    setIsScheduling(true);
    try {
      await schedulePlan(schedulingPlanId, pickStartDate, pickRestWeekdays);
      setSchedulingPlanId(null);
      setPickStartDate("");
      setPickRestWeekdays([]);
      setPickOverlaps([]);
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
                <span className="muted">
                  · starts {formatDateLong(schedule.startDate)} · rest days:{" "}
                  {schedule.restWeekdays.length > 0
                    ? schedule.restWeekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")
                    : "as written in the plan"}
                </span>
              ) : (
                schedulingPlanId !== p.id && (
                  <button type="button" className="link-button" onClick={() => startScheduling(p.id)}>
                    Schedule this plan
                  </button>
                )
              )}

              {schedule &&
                (confirmUnschedule === schedule.id ? (
                  <span className="scheduled-plan-row__confirm">
                    Remove from calendar? Logged workouts and training maxes are kept.
                    <button type="button" className="destructive" onClick={() => void handleUnschedule(schedule.id)}>
                      Confirm
                    </button>
                    <button type="button" className="link-button" onClick={() => setConfirmUnschedule(null)}>
                      Cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link-button" onClick={() => setConfirmUnschedule(schedule.id)}>
                    Remove from calendar
                  </button>
                ))}

              {confirmDelete === p.id ? (
                <span className="scheduled-plan-row__confirm">
                  Delete permanently? Removes it from the calendar and deletes its logged workout history.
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
                <label className="calendar-view__field">
                  Start date
                  <input type="date" value={pickStartDate} onChange={(e) => setPickStartDate(e.target.value)} />
                </label>
                {pickOverlaps.length > 0 && (
                  <div className="overlap-warning">
                    <strong>Overlaps with {pickOverlaps.length === 1 ? "an existing schedule" : "existing schedules"}:</strong>
                    <ul>
                      {pickOverlaps.map(({ schedule: overlapSchedule, rangeStart, rangeEnd }) => (
                        <li key={overlapSchedule.id}>
                          {plans.find((pl) => pl.id === overlapSchedule.planId)?.name ?? "Unknown plan"} (
                          {formatDateLong(rangeStart)}
                          {" – "}
                          {formatDateLong(rangeEnd)})
                        </li>
                      ))}
                    </ul>
                    <p className="muted">
                      You can still schedule it, but on the overlapping dates only one plan's day will show on the
                      calendar grid — which one isn't guaranteed. Best to adjust a start date or shift one of them.
                    </p>
                  </div>
                )}
                <div className="calendar-view__field">
                  <span>Rest days</span>
                  <WeekdayPicker value={pickRestWeekdays} onChange={setPickRestWeekdays} />
                  <p className="muted">
                    Leave blank to use the plan's own rest-day placement as written. Pin weekdays instead to force
                    rest there — training days stay in order and slide into the days around it.
                  </p>
                </div>
                <PlanStartingMaxes planId={p.id} />
                <button
                  type="button"
                  className="primary"
                  onClick={() => void handleSchedule()}
                  disabled={!pickStartDate || isScheduling}
                >
                  {isScheduling ? "Scheduling…" : "Schedule"}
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
