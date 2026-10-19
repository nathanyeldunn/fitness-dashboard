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

type Step = "menu" | "pick" | "confirmWeek";

function formatShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Log Workout" menu: choose the date you trained, then log the next workout in the queue, skip it, jump a week, or pick another day. */
export function LogWorkoutSheet({ onClose, onSelectDay, onBuildFromScratch, onChanged }: Props) {
  const today = todayISO();
  const [dateISO, setDateISO] = useState(today);
  const [data, setData] = useState<LogMenuData | null | undefined>(undefined);
  const [step, setStep] = useState<Step>("menu");
  const [busy, setBusy] = useState(false);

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
      {data === null && (
        <p className="muted">No unfinished plan days. Add a plan to your workout queue under Workouts → Plans, or build a workout from scratch.</p>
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
    </Sheet>
  );
}
