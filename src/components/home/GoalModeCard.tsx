import { useEffect, useState } from "react";
import { MODE_LABEL, PERCENT_RANGE, proteinHint } from "../../lib/calorieTarget";
import { todayISO } from "../../lib/dateUtils";
import { DEFAULT_PERCENT, getBodyGoalHistory, modeAsOf, setBodyGoal } from "../../lib/db/bodyGoal";
import { getRollingAverage } from "../../lib/db/bodyWeight";
import { getCalorieTarget, type CalorieTarget } from "../../lib/db/calorieTarget";
import type { BodyGoalMode } from "../../lib/db/schema";
import { emitHomeDataChanged } from "./dataBus";

const MODES: BodyGoalMode[] = ["bulk", "cut", "recomp"];
const fmtPct = (p: number) => (p > 0 ? `+${p}%` : `${p}%`);

/** Goal mode for the Bodyweight view: pick bulk, cut or recomp, set the calorie percent, and see maintenance and the resulting target. */
export function GoalModeCard({ version }: { version: number }) {
  const [info, setInfo] = useState<CalorieTarget | null>(null);
  const [lbs, setLbs] = useState<number | null>(null);
  const [mode, setMode] = useState<BodyGoalMode | null>(null);
  const [percent, setPercent] = useState(0);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const today = todayISO();
    void Promise.all([getCalorieTarget(today), getBodyGoalHistory(), getRollingAverage(today, 7)]).then(([t, history, avg]) => {
      if (cancelled) return;
      const row = modeAsOf(history, today);
      setInfo(t);
      setLbs(avg?.averageLbs ?? null);
      setMode(row?.mode ?? null);
      setPercent(row?.percent ?? 0);
    });
    return () => {
      cancelled = true;
    };
  }, [version, reload]);

  if (!info) return null;

  const [lo, hi] = mode ? PERCENT_RANGE[mode] : [0, 0];
  const dirty = mode !== info.mode || (mode !== null && percent !== info.percent);
  const hint = mode && lbs ? proteinHint(mode, lbs) : null;

  function pick(m: BodyGoalMode) {
    setMode(m);
    setPercent(DEFAULT_PERCENT[m]);
  }
  async function apply() {
    if (!mode) return;
    await setBodyGoal(todayISO(), mode, percent);
    setReload((v) => v + 1);
    emitHomeDataChanged();
  }

  return (
    <section className="expanded__card">
      <span className="muted">Goal mode</span>
      <div className="bwe__chips" style={{ marginBottom: 0 }}>
        {MODES.map((m) => (
          <button key={m} type="button" className={mode === m ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => pick(m)}>
            {MODE_LABEL[m]}
          </button>
        ))}
      </div>

      {mode === null && <p className="muted">Pick a mode to set a calorie target and score your body progress against it. Until then calories use the plain formula estimate.</p>}

      {mode !== null && mode !== "recomp" && (
        <div className="expanded__row">
          <span>Calories vs maintenance</span>
          <span className="gm__step">
            <button type="button" className="gm__btn" aria-label="Decrease" disabled={percent <= lo} onClick={() => setPercent((p) => p - 1)}>
              −
            </button>
            <strong>{fmtPct(percent)}</strong>
            <button type="button" className="gm__btn" aria-label="Increase" disabled={percent >= hi} onClick={() => setPercent((p) => p + 1)}>
              +
            </button>
          </span>
        </div>
      )}
      {mode === "recomp" && <p className="muted">Recomp eats at maintenance (0%) and is scored on outcomes: strength, protein and training.</p>}

      <div className="expanded__row">
        <span>Maintenance</span>
        <span className="muted">{info.maintenance ? `${info.maintenance.toLocaleString()} kcal · ${info.source}` : "Needs TDEE settings and a weigh-in"}</span>
      </div>
      {info.maintenance !== null && info.source === "Estimated" && <span className="muted">Switches to measured after 10 logged food days and 6 weigh-ins in 14 days, updated weekly.</span>}
      {mode && info.maintenance !== null && (
        <div className="expanded__row">
          <span>Calorie target</span>
          <strong>{Math.round(info.maintenance * (1 + percent / 100)).toLocaleString()} kcal</strong>
        </div>
      )}
      {hint && (
        <span className="muted">
          Protein for {MODE_LABEL[mode!].toLowerCase()}: {hint.minG}-{hint.maxG} g a day at {lbs} lb. Your protein goal is unchanged.
        </span>
      )}

      {mode !== null && (
        <button type="submit" className="expanded__primary" disabled={!dirty} onClick={() => void apply()}>
          {info.mode ? "Update from today" : "Start today"}
        </button>
      )}
    </section>
  );
}
