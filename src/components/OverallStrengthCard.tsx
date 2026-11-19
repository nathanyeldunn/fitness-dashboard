import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../lib/db/strengthData";
import { BIG_4, dotsScore, weakestRelativeLift } from "../lib/strength";
import { LIFT_LABELS, type CanonicalLift } from "../lib/lifts";
import { GROUP_ORDER, MUSCLE_GROUPS } from "../lib/muscles";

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

export const DOTS_BANDS: { min: number; label: string; note: string }[] = [
  { min: 0, label: "Under 200", note: "Newer lifter, early in structured training" },
  { min: 200, label: "200–250", note: "Solid recreational or intermediate lifter" },
  { min: 250, label: "250–300", note: "Strong; a few years of serious training" },
  { min: 300, label: "300–350", note: "Advanced; competitive at local meets" },
  { min: 350, label: "350–400", note: "Very strong; regional-level competitor" },
  { min: 400, label: "400–500", note: "National-level" },
  { min: 500, label: "500+", note: "World-class" },
];

export function bandIndex(dots: number): number {
  let idx = 0;
  DOTS_BANDS.forEach((b, i) => {
    if (dots >= b.min) idx = i;
  });
  return idx;
}

/** Trends-tab strength summary: Big 3 e1RM total (last 90 days), DOTS, per-lift breakdown, and a separate volume row. */
export function OverallStrengthCard() {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);
  const [help, setHelp] = useState(false);
  const [dotsHelp, setDotsHelp] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [volumeHelp, setVolumeHelp] = useState(false);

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
            <span>
              DOTS (bodyweight-adjusted){" "}
              <button type="button" className="overall-strength__help" aria-expanded={dotsHelp} aria-label="What is DOTS?" onClick={() => setDotsHelp((h) => !h)}>
                ?
              </button>
            </span>
            {dots !== null ? <strong>{dots.toFixed(1)}</strong> : <span className="muted">{snap.sex === null ? "Set sex in TDEE settings" : "Log your bodyweight"}</span>}
          </div>
          {dotsHelp && (
            <div className="overall-strength__dots-help">
              <p className="muted">
                DOTS turns your squat, bench and deadlift total into one score that accounts for your bodyweight, so you can compare yourself over time as your weight changes, or against lifters of other sizes. A higher score means you're stronger for your size. It goes up when your total rises, or when your bodyweight drops while your total holds. Yours uses your current total, your 7-day average bodyweight and the sex in your TDEE settings.
              </p>
              <ul className="muscle-map__list">
                {DOTS_BANDS.map((b, i) => (
                  <li key={b.label} className={dots !== null && bandIndex(dots) === i ? "overall-strength__band--you" : undefined}>
                    <span>{b.label}</span>
                    <span>{b.note}</span>
                  </li>
                ))}
              </ul>
              <p className="muted">These bands are a rough community guide, not an official standard. Use them to see where you sit, and the trend over time to see progress.</p>
            </div>
          )}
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
      <div className="overall-strength__volume">
        <button type="button" className="overall-strength__volume-toggle" aria-expanded={volumeOpen} onClick={() => setVolumeOpen((o) => !o)}>
          <span>Weekly volume</span>
          <span>{volumeOpen ? "⌃" : "›"}</span>
        </button>
        <button type="button" className="overall-strength__help" aria-expanded={volumeHelp} aria-label="What is weekly volume?" onClick={() => setVolumeHelp((h) => !h)}>
          ?
        </button>
      </div>
      {volumeHelp && (
        <p className="muted overall-strength__explain">
          Weekly volume is the total work you did over the last 7 days across all weighted exercises. Tonnage is weight × reps added up, and hard sets are working sets at RPE 7 or higher. The bars show each muscle group's share of that work, using your exercise tags (the primary muscle gets two thirds and the secondary one third). It's separate from your strength score: more volume doesn't raise your total, it shows where your training went.
        </p>
      )}
      {volumeOpen && <WeeklyVolume snap={snap} />}
    </div>
  );
}

function WeeklyVolume({ snap }: { snap: StrengthSnapshot }) {
  const { groups, untagged } = snap.weeklyByGroup;
  const rows = [
    ...GROUP_ORDER.map((g) => ({ key: g, label: MUSCLE_GROUPS[g].label, ...groups[g] })),
    ...(untagged.tonnage > 0 ? [{ key: "untagged", label: "Untagged", ...untagged }] : []),
  ];
  const total = snap.weekly.tonnage;
  const max = Math.max(1, ...rows.map((r) => r.tonnage));
  if (total === 0) return <p className="muted">No weighted sets logged in the last 7 days.</p>;
  return (
    <div className="weekly-volume">
      <p className="muted">
        Last 7 days, all weighted exercises: {total.toLocaleString()} lb total tonnage and {snap.weekly.hardSets} hard sets (RPE 7+). Each bar is that muscle group's share of the week.
      </p>
      {rows.map((r) => (
        <div key={r.key} className="weekly-volume__row">
          <span>{r.label}</span>
          <div className="overall-strength__track">
            <div style={{ width: `${(r.tonnage / max) * 100}%`, background: r.key === "untagged" ? "var(--text-disabled)" : "var(--accent)" }} />
          </div>
          <span>
            {Math.round(r.tonnage).toLocaleString()} lb
            <small>{Math.round((r.tonnage / total) * 100)}% · {Math.round(r.hardSets)} sets</small>
          </span>
        </div>
      ))}
      {untagged.tonnage > 0 && <p className="muted">Tag these exercises in Muscle balance to include them in a muscle group.</p>}
    </div>
  );
}
