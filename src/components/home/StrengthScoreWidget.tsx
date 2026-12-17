import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../../lib/db/strengthData";
import { LIFT_LABELS, type CanonicalLift } from "../../lib/lifts";
import { BIG_4, dotsScore, weakestRelativeLift } from "../../lib/strength";
import { DOTS_BANDS, bandIndex } from "../OverallStrengthCard";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const LIFT_COLOR: Record<CanonicalLift, string> = {
  squat: "var(--accent)",
  bench: "var(--chart-2)",
  deadlift: "var(--chart-3)",
  ohp: "var(--chart-4)",
};

function Spark({ values, width, height }: { values: (number | null)[]; width: number; height: number }) {
  const pts = values.map((v, i) => (v === null ? null : ([i, v] as const))).filter((p): p is readonly [number, number] => p !== null);
  if (pts.length < 2) return null;
  const min = Math.min(...pts.map((p) => p[1]));
  const max = Math.max(...pts.map((p) => p[1]));
  const span = max - min || 1;
  const line = pts.map(([i, v]) => `${((i / (values.length - 1)) * (width - 4) + 2).toFixed(1)},${(height - 4 - ((v - min) / span) * (height - 8)).toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StrengthScore({ size }: WidgetRenderProps) {
  const [snap, setSnap] = useState<StrengthSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void getStrengthSnapshot().then((s) => !cancelled && setSnap(s));
    load();
    const unsub = subscribeHomeData(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!snap) return null;
  const total = snap.fullTotal;
  if (total === null) {
    const missing = BIG_4.filter((l) => l !== "ohp" && snap.current[l] === null).map((l) => LIFT_LABELS[l]);
    return (
      <div className="pw">
        <span className="pw__label">Strength score</span>
        <span className="pw__none cw__empty">Log squat, bench and deadlift working sets to see your total. Missing: {missing.join(", ")}.</span>
      </div>
    );
  }

  const delta = snap.fullTotal30dAgo !== null ? total - snap.fullTotal30dAgo : null;
  const dots = snap.bodyweightLbs !== null && snap.sex !== null ? dotsScore(total, snap.bodyweightLbs, snap.sex) : null;
  const band = dots !== null ? DOTS_BANDS[bandIndex(dots)] : null;
  const weakest = weakestRelativeLift(snap.current);
  const deltaEl =
    delta === null ? null : <span className={delta >= 0 ? "orm__up" : "orm__down"}>{`${delta >= 0 ? "+" : "−"}${Math.abs(delta)} lb / 30d`}</span>;
  const dotsMissing = snap.sex === null ? "Set sex in TDEE settings" : "Log your bodyweight";

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">Strength score</span>
        <div className="ww__total">
          {total}
          <span className="pw__label"> lb</span>
        </div>
        <span className="pw__label">e1RM total</span>
        <div className="ww__spacer" />
        <span className="ss__dots">{dots !== null ? <>DOTS <b>{dots.toFixed(1)}</b></> : <span className="pw__label">{dotsMissing}</span>}</span>
      </div>
    );
  }

  if (size === "medium") {
    return (
      <div className="pw">
        <div className="fw__head">
          <span className="pw__label">Strength score</span>
          {deltaEl}
        </div>
        <div className="ss__main">
          <div>
            <div className="ww__total">
              {total}
              <span className="pw__label"> lb</span>
            </div>
            <div className="pw__label">{dots !== null && band ? `DOTS ${dots.toFixed(1)} · ${band.label} band` : dotsMissing}</div>
          </div>
          <Spark values={snap.sparkline} width={90} height={44} />
        </div>
        <div className="ww__spacer" />
        {weakest && (
          <span className="pw__label">
            Relative weak point: <span style={{ color: "var(--warning)" }}>{LIFT_LABELS[weakest]}</span>
          </span>
        )}
      </div>
    );
  }

  const maxLift = Math.max(1, ...BIG_4.map((l) => snap.current[l] ?? 0));
  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Strength score</span>
        {deltaEl}
      </div>
      <div className="ss__main">
        <div className="ww__total">
          {total}
          <span className="pw__label"> lb e1RM total</span>
        </div>
        <Spark values={snap.sparkline} width={80} height={34} />
      </div>
      <div className="ss__dotsrow">
        <span>DOTS (bodyweight-adjusted)</span>
        {dots !== null ? <b>{dots.toFixed(1)}</b> : <span className="pw__label">{dotsMissing}</span>}
      </div>
      {band && dots !== null && (
        <span className="pw__label ss__note">
          {band.label}: {band.note.toLowerCase()}
        </span>
      )}
      <div className="ss__lifts">
        {BIG_4.map((l) => (
          <div key={l} className="ss__lift">
            <span className="pw__label ss__liftname">{LIFT_LABELS[l]}</span>
            <div className="pw__bar">
              <i style={{ width: `${((snap.current[l] ?? 0) / maxLift) * 100}%`, background: weakest === l ? "var(--warning)" : LIFT_COLOR[l] }} />
            </div>
            <span className="pw__label ss__liftval">{snap.current[l] ?? "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export const strengthScoreWidget: WidgetDefinition = {
  id: "strength-score",
  title: "Strength score",
  description: "Big 3 e1RM total, DOTS (bodyweight-adjusted), 30-day change and your per-lift breakdown.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Strength",
  route: "expand-strength-score",
  render: (props) => <StrengthScore {...props} />,
};
