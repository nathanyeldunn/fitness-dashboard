import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import type { PerformedSetRecord } from "../lib/db/schema";
import { setExerciseCanonicalLift, setExerciseOneRepMaxTest } from "../lib/db/exercises";
import { updateCustomExercise } from "../lib/db/customWorkouts";
import { logTrainingMax } from "../lib/db/trainingMaxes";
import { CANONICAL_LIFTS, detectCanonicalLift, epley1RM, LIFT_LABELS, roundToPlate, type CanonicalLift } from "../lib/lifts";

interface Props {
  exercise: {
    id: string;
    name: string;
    isOneRepMaxTest: boolean;
    /** Plan exercises use the override ("none" = suppressed); custom ones a plain nullable lift. */
    liftChoice: CanonicalLift | "none" | null;
  };
  kind: "plan" | "custom";
  /** Day this ran on (YYYY-MM-DD) — the logged max is back-dated to it. */
  date: string | null;
  planId: string | null;
  dayId: string | null;
  sets: PerformedSetRecord[];
}

/** Marks an already-finished exercise as a 1RM test after the fact and logs its Epley max on the workout's own date. */
export function RetroOneRepMaxTest({ exercise, kind, date, planId, dayId, sets }: Props) {
  const [isTest, setIsTest] = useState(exercise.isOneRepMaxTest);
  const [choice, setChoice] = useState(exercise.liftChoice);
  const [logged, setLogged] = useState(false);

  useEffect(() => {
    void db.trainingMaxes.filter((t) => t.sourceExerciseId === exercise.id).count().then((n) => setLogged(n > 0));
  }, [exercise.id]);

  const lift: CanonicalLift | null = choice === "none" ? null : (choice ?? detectCanonicalLift(exercise.name));

  const results = sets
    .filter((s) => (s.setRole ?? "working") !== "warmup" && (s.completed ?? true))
    .map((s) => {
      const w = parseFloat(s.weight ?? "");
      const r = parseInt(s.reps ?? "", 10);
      return Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0 ? epley1RM(w, r) : null;
    })
    .filter((v): v is number => v !== null);
  const calculated = results.length > 0 ? roundToPlate(Math.max(...results)) : null;

  async function toggle(checked: boolean) {
    setIsTest(checked);
    if (kind === "plan") await setExerciseOneRepMaxTest(exercise.id, checked);
    else await updateCustomExercise(exercise.id, { isOneRepMaxTest: checked });
  }

  async function pickLift(value: string) {
    const next = (value === "" ? null : value) as CanonicalLift | "none" | null;
    setChoice(next);
    if (kind === "plan") await setExerciseCanonicalLift(exercise.id, next);
    else await updateCustomExercise(exercise.id, { canonicalLift: next === "none" ? null : next });
  }

  async function apply() {
    if (!lift || calculated === null) return;
    await logTrainingMax(lift, calculated, "epley", {
      planId: planId ?? undefined,
      dayId: dayId ?? undefined,
      exerciseId: exercise.id,
      createdAt: date ? `${date}T12:00:00.000Z` : undefined,
    });
    setLogged(true);
  }

  return (
    <div className="exercise-log-card__1rm-hint">
      <label className="exercise-log-card__1rm-toggle">
        <input type="checkbox" checked={isTest} onChange={(e) => void toggle(e.target.checked)} />
        This was a 1RM test
      </label>
      {isTest && (
        <>
          {!lift && (
            <label className="exercise-log-card__lift-picker">
              Training max
              <select value="" onChange={(e) => void pickLift(e.target.value)}>
                <option value="">Pick a lift…</option>
                {CANONICAL_LIFTS.map((l) => (
                  <option key={l} value={l}>
                    {LIFT_LABELS[l]}
                  </option>
                ))}
              </select>
            </label>
          )}
          {lift && calculated === null && <p className="muted">No completed working set with weight and reps to calculate from.</p>}
          {lift && calculated !== null && (
            <>
              <p>
                Calculated 1RM: <strong>{calculated} lbs</strong> ({LIFT_LABELS[lift]}, Epley)
              </p>
              <button type="button" onClick={() => void apply()} disabled={logged}>
                {logged ? "Logged" : `Log ${calculated} lbs${date ? ` on ${date}` : ""}`}
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}
