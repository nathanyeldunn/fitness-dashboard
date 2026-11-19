import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../lib/db/strengthData";
import { BIG_3, achievedMilestone, milestoneProgress, nextMilestone } from "../lib/strength";
import { LIFT_LABELS } from "../lib/lifts";
import { Barbell } from "./Barbell";
import { useClubCelebration } from "./useClubCelebration";

const LIFT_COLOR = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "#e8b339" } as const;

/** Compact 1000 lb club strip (total, progress, lb to go) that expands in place to the three loaded barbells. */
export function StrengthStrip({ refreshSignal }: { refreshSignal?: number }) {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getStrengthSnapshot().then((s) => !cancelled && setSnap(s));
    return () => {
      cancelled = true;
    };
  }, [refreshSignal]);

  const celebration = useClubCelebration(snap ? snap.trainingMaxTotal : null);

  if (!snap || BIG_3.every((l) => snap.trainingMax[l] === null)) return null;

  const total = snap.trainingMaxTotal;
  const target = nextMilestone(total);
  const toGo = target - total;

  return (
    <div className="strength-strip">
      <button type="button" className="strength-strip__head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <div className="goal-row">
          <span className="label">{total >= 1000 ? `${achievedMilestone(total).toLocaleString()} lb club` : "1000 lb club"}</span>
          <span className="strength-strip__pill">{toGo} lb to go</span>
        </div>
        <div className="strength-strip__total">
          {total.toLocaleString()}
          <small> / {target.toLocaleString()} lb</small>
        </div>
        <div className="strength-strip__track" role="progressbar" aria-valuemin={0} aria-valuemax={target} aria-valuenow={total}>
          <div style={{ width: `${milestoneProgress(total) * 100}%` }} />
        </div>
      </button>
      {open && (
        <div className="strength-strip__bars">
          {BIG_3.map((l) => (
            <div key={l}>
              <div className="goal-row strength-strip__lift">
                <span style={{ color: LIFT_COLOR[l] }}>{LIFT_LABELS[l]}</span>
                <span>{snap.trainingMax[l] !== null ? `${snap.trainingMax[l]} lb` : "No data yet"}</span>
              </div>
              <Barbell weight={snap.trainingMax[l] ?? 0} color={LIFT_COLOR[l]} label={LIFT_LABELS[l]} />
            </div>
          ))}
          <p className="strength-strip__note">Your latest training max for each lift, to the nearest 5 lb.</p>
        </div>
      )}
      {celebration}
    </div>
  );
}
