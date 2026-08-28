import { useEffect, useState } from "react";
import { CANONICAL_LIFTS, LIFT_LABELS, epley1RM, roundToPlate, type CanonicalLift } from "../lib/lifts";
import { getLatestTrainingMax, logTrainingMax } from "../lib/db/trainingMaxes";

interface LiftState {
  weight: string;
  reps: string;
  lastKnown: number | null;
  applied: boolean;
}

const emptyState: LiftState = { weight: "", reps: "", lastKnown: null, applied: false };

export function IndependentOneRepMaxTests() {
  const [byLift, setByLift] = useState<Record<CanonicalLift, LiftState>>(() =>
    Object.fromEntries(CANONICAL_LIFTS.map((l) => [l, emptyState])) as Record<CanonicalLift, LiftState>,
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.all(CANONICAL_LIFTS.map((lift) => getLatestTrainingMax(lift))).then((results) => {
      if (cancelled) return;
      setByLift((prev) => {
        const next = { ...prev };
        CANONICAL_LIFTS.forEach((lift, i) => {
          next[lift] = { ...next[lift], lastKnown: results[i]?.value ?? null };
        });
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function updateField(lift: CanonicalLift, field: "weight" | "reps", value: string) {
    setByLift((prev) => ({ ...prev, [lift]: { ...prev[lift], [field]: value, applied: false } }));
  }

  async function apply(lift: CanonicalLift, calculatedMax: number) {
    await logTrainingMax(lift, calculatedMax, "epley");
    setByLift((prev) => ({ ...prev, [lift]: { ...prev[lift], applied: true, lastKnown: calculatedMax } }));
  }

  return (
    <section className="check-in-section independent-tests">
      <h3>1RM Test</h3>
      <div className="independent-tests__panel">
        {CANONICAL_LIFTS.map((lift) => {
            const state = byLift[lift];
            const weight = parseFloat(state.weight);
            const reps = parseInt(state.reps, 10);
            const calculatedMax =
              Number.isFinite(weight) && Number.isFinite(reps) && weight > 0 && reps > 0
                ? roundToPlate(epley1RM(weight, reps))
                : null;
            return (
              <div className="independent-tests__row" key={lift}>
                <div className="independent-tests__header">
                  <span className="independent-tests__label">{LIFT_LABELS[lift]}</span>
                  <span className="muted">
                    {state.lastKnown !== null ? `last known max: ${state.lastKnown} lbs` : "no prior value logged"}
                  </span>
                </div>
                <div className="independent-tests__inputs">
                  <input
                    className="independent-tests__input"
                    placeholder="weight"
                    value={state.weight}
                    onChange={(e) => updateField(lift, "weight", e.target.value)}
                  />
                  <input
                    className="independent-tests__input"
                    placeholder="reps"
                    value={state.reps}
                    onChange={(e) => updateField(lift, "reps", e.target.value)}
                  />
                  {calculatedMax !== null && (
                    <span className="independent-tests__calculated">Calculated 1RM: {calculatedMax} lbs</span>
                  )}
                </div>
                {calculatedMax !== null && (
                  <button
                    type="button"
                    className="btn-toggle btn-toggle--sm"
                    disabled={state.applied}
                    onClick={() => void apply(lift, calculatedMax)}
                  >
                    {state.applied
                      ? "Logged — will suggest this for your next plan's starting max"
                      : `Log as new ${LIFT_LABELS[lift]} max`}
                  </button>
                )}
              </div>
          );
        })}
      </div>
    </section>
  );
}
