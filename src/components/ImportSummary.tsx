import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import type { DayRecord, ExerciseRecord, PlanRecord, WeekRecord } from "../lib/db/schema";

interface Props {
  planId: string;
  planName: string;
  onUploadAnother: () => void;
}

export function ImportSummary({ planId, planName, onUploadAnother }: Props) {
  const [plan, setPlan] = useState<PlanRecord | null>(null);
  const [weeks, setWeeks] = useState<WeekRecord[]>([]);
  const [days, setDays] = useState<DayRecord[]>([]);
  const [oneRepMaxExercises, setOneRepMaxExercises] = useState<Array<ExerciseRecord & { dayDisplayId: string }>>([]);

  useEffect(() => {
    void (async () => {
      const p = await db.plans.get(planId);
      const w = await db.weeks.where("planId").equals(planId).sortBy("order");
      const d = (await db.days.where("planId").equals(planId).sortBy("order")).filter((day) => !day.archived);
      const dayIds = d.map((day) => day.id);
      const exercises = await db.exercises.where("dayId").anyOf(dayIds).toArray();
      const dayById = new Map(d.map((day) => [day.id, day]));
      const testExercises = exercises
        .filter((e) => e.isOneRepMaxTest)
        .map((e) => ({ ...e, dayDisplayId: dayById.get(e.dayId)?.displayId ?? "" }));

      setPlan(p ?? null);
      setWeeks(w);
      setDays(d);
      setOneRepMaxExercises(testExercises);
    })();
  }, [planId]);

  return (
    <div className="import-summary">
      <h1>Imported "{planName}"</h1>
      <p className="muted">
        Saved to this browser's local storage on {plan ? new Date(plan.importedAt).toLocaleString() : "…"}.
      </p>
      <div className="summary-bar">
        <span>{weeks.length} weeks</span>
        <span>{days.filter((d) => d.kind === "training").length} training days</span>
        <span>{days.filter((d) => d.kind === "rest").length} rest days</span>
        <span>{oneRepMaxExercises.length} exercises marked as 1RM tests</span>
      </div>

      {oneRepMaxExercises.length > 0 && (
        <>
          <h4>1RM test exercises</h4>
          <ul className="import-summary__days">
            {oneRepMaxExercises.map((e) => (
              <li key={e.id}>
                {e.dayDisplayId} — {e.name}
              </li>
            ))}
          </ul>
        </>
      )}

      <h4>Days</h4>
      <ul className="import-summary__days">
        {days.map((d) => (
          <li key={d.id}>{d.displayId}</li>
        ))}
      </ul>

      <button type="button" className="primary" onClick={onUploadAnother}>
        Upload another spreadsheet
      </button>
    </div>
  );
}
