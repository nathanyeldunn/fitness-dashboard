import { useEffect, useState } from "react";
import { todayISO } from "../lib/dateUtils";
import { addDaysISO } from "../lib/dateUtils";
import { createWorkoutFromTemplate, getDateConflicts, type DateConflicts, type TemplateListItem } from "../lib/db/templates";
import { Sheet } from "./Sheet";

interface Props {
  template: TemplateListItem;
  mode: "start" | "assign";
  onClose: () => void;
  /** Called after the workout is created. `started` is true for Start-now so the caller can open it. */
  onCreated: (date: string, started: boolean) => void;
}

type PlanChoice = "replace" | "both" | null;

/** Start a template today, or assign it to a date. Asks before touching an existing workout or a scheduled plan day. */
export function TemplateUseSheet({ template, mode, onClose, onCreated }: Props) {
  const [date, setDate] = useState(mode === "start" ? todayISO() : addDaysISO(todayISO(), 1));
  const [conflicts, setConflicts] = useState<DateConflicts | null>(null);
  const [planChoice, setPlanChoice] = useState<PlanChoice>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setConflicts(null);
    setPlanChoice(null);
    void getDateConflicts(date).then((c) => !cancelled && setConflicts(c));
    return () => {
      cancelled = true;
    };
  }, [date]);

  const needsPlanChoice = conflicts?.pendingPlanDayId != null;
  const blocked = conflicts?.existingWorkoutCompleted === true;
  const ready = conflicts !== null && !blocked && (!needsPlanChoice || planChoice !== null) && Boolean(date) && !busy;

  async function handleConfirm() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await createWorkoutFromTemplate(template.id, date, { keepPlanDay: planChoice === "both", startNow: mode === "start" });
      onCreated(date, mode === "start");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the workout.");
      setBusy(false);
    }
  }

  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>{mode === "start" ? "Start" : "Assign"} “{template.name}”</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>

      {mode === "assign" && (
        <label className="calendar-view__field">
          Date
          <input type="date" value={date} min={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
      )}
      {mode === "start" && <p className="muted">Logs as today’s workout.</p>}

      {blocked && <p className="error">That date already has a completed workout.</p>}

      {conflicts?.existingWorkout && !blocked && conflicts.existingWorkoutHasContent && (
        <p className="error">
          This date already has an unfinished workout (“{conflicts.existingWorkout.title}”). Continuing replaces it and deletes any sets logged in it.
        </p>
      )}

      {needsPlanChoice && !blocked && (
        <fieldset className="template-sheet__choices">
          <legend>A plan workout is scheduled for this date.</legend>
          <label>
            <input type="radio" name="plan-choice" checked={planChoice === "replace"} onChange={() => setPlanChoice("replace")} />
            Replace it — finishing this workout marks the plan day done
          </label>
          <label>
            <input type="radio" name="plan-choice" checked={planChoice === "both"} onChange={() => setPlanChoice("both")} />
            Do both — the plan day stays on the calendar, still to do
          </label>
        </fieldset>
      )}

      {error && <p className="error">{error}</p>}

      <button type="button" className="primary" onClick={() => void handleConfirm()} disabled={!ready}>
        {mode === "start" ? "Start workout" : "Assign"}
      </button>
    </Sheet>
  );
}
