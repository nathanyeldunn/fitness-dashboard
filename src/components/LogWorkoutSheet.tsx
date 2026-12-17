import { Fragment, useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../lib/dateUtils";
import {
  getLogMenuData,
  logNextWorkout,
  logPickedDay,
  skipNextDay,
  skipToNextWeek,
  getPlanOutlines,
  startPlanFromDay,
  type LogMenuData,
  type OutlineDay,
  type PlanOutline,
} from "../lib/db/planPointer";
import { planRestart } from "../lib/planRestart";
import { Sheet } from "./Sheet";

interface Props {
  onClose: () => void;
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (dateISO: string) => void;
  onChanged: () => Promise<void>;
  /** Date the sheet opens on; today when omitted. */
  initialDate?: string;
}

type Step = "menu" | "pick" | "confirmWeek" | "place" | "confirmPlace";

function formatShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Log Workout" menu: choose the date you trained, then log the next workout in the queue, skip it, jump a week, or pick another day. */
export function LogWorkoutSheet({ onClose, onSelectDay, onBuildFromScratch, onChanged, initialDate }: Props) {
  const today = todayISO();
  const [dateISO, setDateISO] = useState(initialDate ?? today);
  const [data, setData] = useState<LogMenuData | null | undefined>(undefined);
  const [step, setStep] = useState<Step>("menu");
  const [busy, setBusy] = useState(false);
  const [outlines, setOutlines] = useState<PlanOutline[]>([]);
  const [scheduleId, setScheduleId] = useState<string | null>(null);
  const [target, setTarget] = useState<OutlineDay | null>(null);

  async function openPlacePicker() {
    const result = await getPlanOutlines();
    setOutlines(result.outlines);
    setScheduleId(result.activeScheduleId);
    setStep("place");
  }

  /** Moves the plan pointer and returns to the menu, so the new next workout can be logged right away. */
  async function movePlace() {
    if (busy || !scheduleId || !target) return;
    setBusy(true);
    try {
      await startPlanFromDay(scheduleId, target.calendarDayId);
      await onChanged();
      setData(await getLogMenuData());
      setStep("menu");
    } finally {
      setBusy(false);
    }
  }

  const outline = outlines.find((o) => o.scheduleId === scheduleId);
  // Preview of what moving to `target` would change, for the confirm step.
  const change = target
    ? planRestart(
        outlines.slice(0, outlines.findIndex((o) => o.scheduleId === scheduleId) + 1).flatMap((o) =>
          o.days.map((d) => ({
            id: d.calendarDayId,
            status: d.status === "done" ? ("completed" as const) : d.status === "skipped" ? ("skipped" as const) : ("scheduled" as const),
          })),
        ),
        target.calendarDayId,
      )
    : null;
  const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

  useEffect(() => {
    let cancelled = false;
    void getLogMenuData().then((d) => {
      if (!cancelled) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: () => Promise<string | null | void | number>, openAfter = false) {
    if (busy) return;
    setBusy(true);
    try {
      const result = await action();
      await onChanged();
      onClose();
      if (openAfter && typeof result === "string") onSelectDay(result);
    } finally {
      setBusy(false);
    }
  }

  const quickDates = [today, addDaysISO(today, -1), addDaysISO(today, -2)];

  return (
    <Sheet onClose={onClose}>
      <h3>Log workout</h3>

      <div className="day-detail__actions">
        {quickDates.map((d, i) => (
          <button
            key={d}
            type="button"
            className="btn-toggle btn-toggle--sm"
            aria-pressed={dateISO === d}
            onClick={() => {
              setDateISO(d);
              setStep("menu");
            }}
          >
            {i === 0 ? "Today" : i === 1 ? "Yesterday" : formatShort(d)}
          </button>
        ))}
        <input
          type="date"
          value={dateISO}
          onChange={(e) => {
            if (e.target.value) {
              setDateISO(e.target.value);
              setStep("menu");
            }
          }}
        />
      </div>
      <p className="muted">Training on {formatShort(dateISO)}</p>

      {data === undefined && <p className="muted">Loading…</p>}
      {data === null && step === "menu" && (
        <div className="day-detail__actions">
          <p className="muted">No unfinished plan days. Add a plan to your workout queue under Workouts → Plans, or build a workout from scratch.</p>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void openPlacePicker()}>
            Restart from an earlier day
          </button>
        </div>
      )}

      {data && step === "menu" && (
        <div className="day-detail__actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => void run(() => logNextWorkout(dateISO), true)}
          >
            Next workout in plan
            <span style={{ opacity: 0.85 }}> — {data.next.weekLabel} · {data.next.label}</span>
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void run(() => skipNextDay())}>
            Skip this day ({data.next.label})
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => setStep("confirmWeek")}>
            Skip to next week
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => setStep("pick")}>
            Pick a different plan day
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void openPlacePicker()}>
            Move my place in the plan
          </button>
          <button
            type="button"
            className="btn-toggle"
            disabled={busy}
            onClick={() => {
              onClose();
              onBuildFromScratch(dateISO);
            }}
          >
            Custom or template workout
          </button>
        </div>
      )}

      {data && step === "confirmWeek" && (
        <div className="day-detail__actions">
          <p>
            Skip {data.weekRemaining.length} remaining {data.weekRemaining.length === 1 ? "day" : "days"} in{" "}
            {data.next.weekLabel} and move on to the next week? Days already completed stay as logged.
          </p>
          <button type="button" className="destructive" disabled={busy} onClick={() => void run(() => skipToNextWeek())}>
            Skip to next week
          </button>
          <button type="button" className="link-button" onClick={() => setStep("menu")}>
            Back
          </button>
        </div>
      )}

      {data && step === "pick" && (
        <div className="day-detail__actions">
          {data.pickable.map((d) => (
            <button
              key={d.calendarDayId}
              type="button"
              className="btn-toggle"
              disabled={busy}
              onClick={() => void run(() => logPickedDay(d.calendarDayId, dateISO), true)}
            >
              {d.weekLabel} · {d.label}
            </button>
          ))}
          <button type="button" className="link-button" onClick={() => setStep("menu")}>
            Back
          </button>
        </div>
      )}

      {step === "place" && (
        <div className="day-detail__actions">
          <p className="muted" style={{ flexBasis: "100%" }}>Choose the day to continue from, earlier or later.</p>
          {outlines.length > 1 &&
            outlines.map((o) => (
              <button
                key={o.scheduleId}
                type="button"
                className="btn-toggle btn-toggle--sm"
                aria-pressed={o.scheduleId === scheduleId}
                onClick={() => setScheduleId(o.scheduleId)}
              >
                {o.planName}
              </button>
            ))}
          {outline?.days.map((d, i) => (
            <Fragment key={d.calendarDayId}>
              {d.weekLabel !== outline.days[i - 1]?.weekLabel && <h4 style={{ flexBasis: "100%", margin: "8px 0 0" }}>{d.weekLabel}</h4>}
              <button
                type="button"
                className="btn-toggle"
                onClick={() => {
                  setTarget(d);
                  setStep("confirmPlace");
                }}
              >
                {d.label}
                <span style={{ opacity: 0.65 }}>
                  {d.isNext ? " — next up" : d.status === "done" ? " — done" : d.status === "skipped" ? " — skipped" : ""}
                </span>
              </button>
            </Fragment>
          ))}
          {outlines.length === 0 && <p className="muted">No plans in your workout queue.</p>}
          <button type="button" className="link-button" onClick={() => setStep("menu")}>
            Back
          </button>
        </div>
      )}

      {step === "confirmPlace" && target && change && (
        <div className="day-detail__actions">
          <p style={{ flexBasis: "100%" }}>
            Continue from {target.weekLabel} · {target.label}?
          </p>
          {change.archive.length > 0 && (
            <p className="muted" style={{ flexBasis: "100%" }}>{days(change.archive.length)} already done will open again. What you logged stays in History.</p>
          )}
          {change.requeue.length > 0 && <p className="muted" style={{ flexBasis: "100%" }}>{days(change.requeue.length)} you skipped will be back in the queue.</p>}
          {change.skip.length > 0 && (
            <p className="muted" style={{ flexBasis: "100%" }}>{days(change.skip.length)} before it will be marked skipped. You can come back to them later.</p>
          )}
          <button type="button" className="primary" disabled={busy} onClick={() => void movePlace()}>
            Continue from this day
          </button>
          <button type="button" className="link-button" onClick={() => setStep("place")}>
            Back
          </button>
        </div>
      )}
    </Sheet>
  );
}
