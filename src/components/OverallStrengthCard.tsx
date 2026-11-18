import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../lib/db/strengthData";
import { BIG_4, dotsScore, weakestRelativeLift } from "../lib/strength";
import { LIFT_LABELS, type CanonicalLift } from "../lib/lifts";

const LIFT_COLOR: Record<CanonicalLift, string> = {
  squat: "var(--series-squat)",
  bench: "var(--series-bench)",
  deadlift: "var(--series-deadlift)",
  ohp: "var(--series-ohp)",
};

function Sparkline({ values }: { values: (number | null)[] }) {
  const pts = values.map((v, i) => (v === null ? null : ([i, v] as const))).filter((p): p is readonly [number, number] => p !== null);
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p[1]));
  const max = Math.max(...pts.map((p) => p[1]));
  const span = max - min || 1;
  const line = pts.map(([i, v]) => `${(i / (values.length - 1)) * 70},${26 - ((v - min) / span) * 22}`).join(" ");
  return (
    <svg viewBox="0 0 70 28" width="70" height="28" aria-hidden="true">
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/** Trends-tab strength summary: Big 3 e1RM total (last 90 days), DOTS, per-lift breakdown, and a separate volume row. */
export function OverallStrengthCard() {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [help, setHelp] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);

  useEffect(() => {
    void getStrengthSnapshot().then(setSnap);
  }, []);

  if (!snap) return null;
  const total = snap.fullTotal;
  const delta = total !== null && snap.fullTotal30dAgo !== null ? total - snap.fullTotal30dAgo : null;
  const weakest = weakestRelativeLift(snap.current);
  const maxLift = Math.max(1, ...BIG_4.map((l) => snap.current[l] ?? 0));
  const dots = total !== null && snap.bodyweightLbs !== null && snap.sex !== null ? dotsScore(total, snap.bodyweightLbs, snap.sex) : null;

  return (
    <div className="dashboard-chart overall-strength">
      <div className="goal-row">
        <span className="dashboard-chart__label">
          Overall strength{" "}
          <button type="button" className="overall-strength__help" aria-expanded={help} aria-label="What do these numbers mean?" onClick={() => setHelp((h) => !h)}>
            ?
          </button>
        </span>
        {delta !== null && <span className={delta >= 0 ? "overall-strength__delta" : "overall-strength__delta overall-strength__delta--down"}>{delta >= 0 ? "+" : ""}{delta} lb / 30d</span>}
      </div>
      {help && (
        <p className="muted overall-strength__explain">
          e1RM total is your current estimated one-rep max for squat, bench and deadlift added together. Each lift's number is your best from the latest 4 weeks you trained it, so a break keeps your last real number and old peaks drop off. DOTS adjusts that total for bodyweight (7-day average) so it can be compared as you gain or lose weight.
        </p>
      )}
      {total === null ? (
        <p className="muted">Log squat, bench and deadlift working sets to see your total. Missing: {BIG_4.filter((l) => l !== "ohp" && snap.current[l] === null).map((l) => LIFT_LABELS[l]).join(", ")}.</p>
      ) : (
        <>
          <div className="overall-strength__main">
            <span className="overall-strength__total">
              {total}
              <small> lb e1RM total</small>
            </span>
            <Sparkline values={snap.sparkline} />
          </div>
          <div className="overall-strength__dots">
            <span>DOTS (bodyweight-adjusted)</span>
            {dots !== null ? <strong>{dots.toFixed(1)}</strong> : <span className="muted">{snap.sex === null ? "Set sex in Calories settings" : "Log your bodyweight"}</span>}
          </div>
        </>
      )}
      <div className="overall-strength__lifts">
        {BIG_4.map((l) => (
          <div key={l} className="overall-strength__lift">
            <span>{LIFT_LABELS[l]}</span>
            <div className="overall-strength__track">
              <div style={{ width: `${((snap.current[l] ?? 0) / maxLift) * 100}%`, background: weakest === l ? "var(--warning)" : LIFT_COLOR[l] }} />
            </div>
            <span>{snap.current[l] ?? "—"}</span>
          </div>
        ))}
      </div>
      {weakest && <p className="muted">{LIFT_LABELS[weakest]} is your relative weak point compared with typical lift proportions.</p>}
      <button type="button" className="overall-strength__volume" aria-expanded={volumeOpen} onClick={() => setVolumeOpen((o) => !o)}>
        <span>Weekly volume (not part of strength)</span>
        <span>{volumeOpen ? "⌃" : "›"}</span>
      </button>
      {volumeOpen && (
        <p className="muted">
          Last 7 days on the main lifts: {snap.weekly.hardSets} hard sets (RPE 7+) and {snap.weekly.tonnage.toLocaleString()} lb of tonnage.
        </p>
      )}
    </div>
  );
}
