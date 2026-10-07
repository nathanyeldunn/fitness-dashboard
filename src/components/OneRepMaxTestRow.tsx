import { useEffect, useState } from "react";
import { LIFT_LABELS, epley1RM, roundToPlate, type CanonicalLift } from "../lib/lifts";
import { getLatestTrainingMax, logTrainingMax } from "../lib/db/trainingMaxes";

interface Props {
  lift: CanonicalLift;
}

/**
 * One lift's "log a new training max" row — either test it (weight × reps,
 * Epley) or type a known value directly. Extracted from the old
 * IndependentOneRepMaxTests (Phase D2) so it can be reused both there
 * (all 4 lifts together, e.g. in a from-scratch "1RM test day" workout) and
 * as one row of the unified per-lift Settings section. Writes only to the
 * global trainingMaxes history — never plan-specific; applying it to a
 * particular plan's starting max is a separate action (PlanStartingMaxForLift).
 */
export function OneRepMaxTestRow({ lift }: Props) {
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [manualValue, setManualValue] = useState("");
  const [lastKnown, setLastKnown] = useState<number | null>(null);
  const [justLogged, setJustLogged] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getLatestTrainingMax(lift).then((rec) => {
      if (!cancelled) setLastKnown(rec?.value ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [lift]);

  const w = parseFloat(weight);
  const r = parseInt(reps, 10);
  const calculatedMax = Number.isFinite(w) && Number.isFinite(r) && w > 0 && r > 0 ? roundToPlate(epley1RM(w, r)) : null;

  async function logCalculated() {
    if (calculatedMax === null) return;
    await logTrainingMax(lift, calculatedMax, "epley");
    setLastKnown(calculatedMax);
    setJustLogged(calculatedMax);
  }

  async function logManual() {
    const value = parseFloat(manualValue);
    if (!Number.isFinite(value) || value <= 0) return;
    await logTrainingMax(lift, value, "manual");
    setLastKnown(value);
    setJustLogged(value);
    setManualValue("");
  }

  return (
    <div className="independent-tests__row">
      <div className="independent-tests__header">
        <span className="independent-tests__label">{LIFT_LABELS[lift]}</span>
        <span className="muted">{lastKnown !== null ? `last known max: ${lastKnown} lbs` : "no prior value logged"}</span>
      </div>
      <div className="independent-tests__inputs">
        <input
          className="independent-tests__input"
          placeholder="weight"
          value={weight}
          inputMode="decimal"
          onChange={(e) => {
            setWeight(e.target.value);
            setJustLogged(null);
          }}
        />
        <input
          className="independent-tests__input"
          placeholder="reps"
          value={reps}
          inputMode="numeric"
          onChange={(e) => {
            setReps(e.target.value);
            setJustLogged(null);
          }}
        />
        {calculatedMax !== null && <span className="independent-tests__calculated">Calculated 1RM: {calculatedMax} lbs</span>}
      </div>
      {calculatedMax !== null && (
        <button
          type="button"
          className="btn-toggle btn-toggle--sm"
          disabled={justLogged === calculatedMax}
          onClick={() => void logCalculated()}
        >
          {justLogged === calculatedMax ? "Logged" : `Log as new ${LIFT_LABELS[lift]} max`}
        </button>
      )}
      <div className="independent-tests__inputs">
        <span className="muted">or enter a known value</span>
        <input
          className="independent-tests__input"
          type="number"
          inputMode="decimal"
          step="2.5"
          placeholder="value"
          value={manualValue}
          onChange={(e) => setManualValue(e.target.value)}
        />
        <button type="button" className="btn-toggle btn-toggle--sm" disabled={!manualValue} onClick={() => void logManual()}>
          Log
        </button>
      </div>
    </div>
  );
}
