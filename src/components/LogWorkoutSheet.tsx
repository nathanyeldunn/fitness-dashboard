import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../lib/dateUtils";
import {
  getLogMenuData,
  logNextWorkout,
  logPickedDay,
  skipNextDay,
  skipToNextWeek,
  type LogMenuData,
} from "../lib/db/planPointer";
import { Sheet } from "./Sheet";

interface Props {
  onClose: () => void;
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (dateISO: string) => void;
  onChanged: () => Promise<void>;
}

type Step = "menu" | "behind" | "pick" | "confirmWeek";

function formatShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Log Workout" menu: choose the date you trained, then log the next plan day, skip, jump a week, or pick another day. */
export function LogWorkoutSheet({ onClose, onSelectDay, onBuildFromScratch, onChanged }: Props) {
  const today = todayISO();
  const [dateISO, setDateISO] = useState(today);
  const [data, setData] = useState<LogMenuData | null | undefined>(undefined);
  const [step, setStep] = useState<Step>("menu");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getLogMenuData(dateISO).then((d) => {
      if (!cancelled) setData(d);
    });
    return () => {
      cancelled = true;
    };
  }, [dateISO]);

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
      {data === null && (
        <p className="muted">No unfinished plan days. Schedule a plan from the calendar, or build a workout from scratch.</p>
      )}

      {data && step === "menu" && (
        <div className="day-detail__actions">
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={() => (data.overdue.length > 0 ? setStep("behind") : void run(() => logNextWorkout(dateISO, false), true))}
          >
            Next workout in plan
            <span style={{ opacity: 0.85 }}> — {data.next.weekLabel} · {data.next.label}</span>
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void run(() => skipNextDay(dateISO))}>
            Skip this day ({data.next.label})
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => setStep("confirmWeek")}>
            Skip to next week
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => setStep("pick")}>
            Pick a different plan day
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

      {data && step === "behind" && (
        <div className="day-detail__actions">
          <p>
            You're behind: {data.overdue.length} planned {data.overdue.length === 1 ? "day was" : "days were"} scheduled before{" "}
            {formatShort(dateISO)} and never logged.
          </p>
          <button type="button" className="primary" disabled={busy} onClick={() => void run(() => logNextWorkout(dateISO, false), true)}>
            Do {data.next.label} now — plan slides later
          </button>
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void run(() => logNextWorkout(dateISO, true), true)}>
            Skip the missed {data.overdue.length === 1 ? "day" : `${data.overdue.length} days`} and do the next one
          </button>
          <button type="button" className="link-button" onClick={() => setStep("menu")}>
            Back
          </button>
        </div>
      )}

      {data && step === "confirmWeek" && (
        <div className="day-detail__actions">
          <p>
            Skip {data.weekRemaining.length} remaining {data.weekRemaining.length === 1 ? "day" : "days"} in{" "}
            {data.next.weekLabel} and start the next week tomorrow? Days already completed stay as logged.
          </p>
          <button type="button" className="destructive" disabled={busy} onClick={() => void run(() => skipToNextWeek(dateISO))}>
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
    </Sheet>
  );
}
