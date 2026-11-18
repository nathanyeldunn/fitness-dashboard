import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../lib/db/strengthData";
import { BIG_3, achievedMilestone, milestoneProgress, nextMilestone } from "../lib/strength";
import { LIFT_LABELS } from "../lib/lifts";
import { Barbell } from "./Barbell";
import { MilestoneCelebration } from "./MilestoneCelebration";

const STORAGE_KEY = "strength.celebratedMilestone";
const LIFT_COLOR = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "#e8b339" } as const;

function readCelebrated(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
}

function writeCelebrated(value: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    /* storage unavailable: the celebration may repeat, which is harmless */
  }
}

/** Compact 1000 lb club strip (total, progress, lb to go) that expands in place to the three loaded barbells. */
export function StrengthStrip({ refreshSignal }: { refreshSignal?: number }) {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [open, setOpen] = useState(false);
  const [celebrate, setCelebrate] = useState<{ milestone: number; total: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getStrengthSnapshot().then((s) => {
      if (cancelled) return;
      setSnap(s);
      const achieved = achievedMilestone(s.trainingMaxTotal);
      const stored = readCelebrated();
      if (stored === null) {
        // First run: record where you already are so existing progress doesn't trigger a celebration.
        writeCelebrated(achieved);
      } else if (achieved > stored) {
        writeCelebrated(achieved);
        setCelebrate({ milestone: achieved, total: s.trainingMaxTotal });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshSignal]);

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
      {celebrate && <MilestoneCelebration milestone={celebrate.milestone} total={celebrate.total} onClose={() => setCelebrate(null)} />}
    </div>
  );
}
