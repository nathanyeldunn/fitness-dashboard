import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../../lib/db/strengthData";
import { LIFT_LABELS } from "../../lib/lifts";
import { BIG_3, achievedMilestone, milestoneProgress, nextMilestone } from "../../lib/strength";
import { Barbell } from "../Barbell";
import { useClubCelebration } from "../useClubCelebration";
import { subscribeHomeData } from "./dataBus";
import { ProgressRing } from "./ProgressRing";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const LIFT_COLOR = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "var(--chart-4)" } as const;
const ACCENT = "var(--accent)";

function Club({ size, page }: WidgetRenderProps) {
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

  // In a paged tile every page renders; only one of them hosts the celebration.
  const celebration = useClubCelebration(snap ? snap.trainingMaxTotal : null, page === null || page === "total");

  if (!snap) return null;
  if (BIG_3.every((l) => snap.trainingMax[l] === null)) {
    return (
      <div className="pw">
        <span className="pw__label">1000 lb club</span>
        <span className="pw__none cw__empty">No lift data yet. Log or test your squat, bench and deadlift.</span>
      </div>
    );
  }

  const total = snap.trainingMaxTotal;
  const target = nextMilestone(total);
  const toGo = target - total;
  const title = total >= 1000 ? `${achievedMilestone(total).toLocaleString()} lb club` : "1000 lb club";
  const pill = <span className="cw__pill">{toGo} lb to go</span>;

  if (size === "small") {
    const lift = page && page !== "total" ? (page as (typeof BIG_3)[number]) : null;
    if (lift) {
      const w = snap.trainingMax[lift];
      return (
        <div className="pw cw__lift-page">
          <span className="pw__label" style={{ color: LIFT_COLOR[lift] }}>
            {LIFT_LABELS[lift]}
          </span>
          <div className="ww__total">
            {w ?? "—"}
            <span className="pw__label"> lb</span>
          </div>
          <Barbell weight={w ?? 0} color={LIFT_COLOR[lift]} label={LIFT_LABELS[lift]} />
        </div>
      );
    }
    return (
      <div className="pw pw--center">
        {celebration}
        <span className="pw__label cw__small-label">{title}</span>
        <ProgressRing size={78} strokeWidth={8} fraction={milestoneProgress(total)} color={ACCENT}>
          <b className="pw__ring-value">{total.toLocaleString()}</b>
        </ProgressRing>
        <span className="pw__label cw__togo">{toGo} lb to go</span>
      </div>
    );
  }

  const head = (
    <div className="fw__head">
      <span className="pw__label">{title}</span>
      {pill}
    </div>
  );
  const totalLine = (
    <div className="ww__total">
      {total.toLocaleString()}
      <span className="pw__label"> / {target.toLocaleString()} lb</span>
    </div>
  );
  const bar = (
    <div className="pw__bar">
      <i style={{ width: `${milestoneProgress(total) * 100}%`, background: ACCENT }} />
    </div>
  );

  if (size === "medium") {
    return (
      <div className="pw">
        {celebration}
        {head}
        {totalLine}
        {bar}
        <div className="ww__spacer" />
        <div className="cw__lifts">
          {BIG_3.map((l) => (
            <div key={l} className="cw__lift">
              <div className="pw__label" style={{ color: LIFT_COLOR[l] }}>
                {LIFT_LABELS[l]}
              </div>
              {snap.trainingMax[l] ?? "—"}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="pw">
      {celebration}
      {head}
      {totalLine}
      {bar}
      <div className="cw__bars">
        {BIG_3.map((l) => (
          <div key={l}>
            <div className="fw__head cw__bar-head">
              <span style={{ color: LIFT_COLOR[l] }}>{LIFT_LABELS[l]}</span>
              <span className="pw__label">{snap.trainingMax[l] !== null ? `${snap.trainingMax[l]} lb` : "No data yet"}</span>
            </div>
            <Barbell weight={snap.trainingMax[l] ?? 0} color={LIFT_COLOR[l]} label={LIFT_LABELS[l]} />
          </div>
        ))}
      </div>
      <span className="pw__label ww__last-note">Latest training max per lift, to the nearest 5 lb</span>
    </div>
  );
}

export const clubWidget: WidgetDefinition = {
  id: "club",
  title: "1000 lb club",
  description: "Big 3 training-max total toward 1,000 lb (then every 100 lb). Small can swipe through each lift.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  pages: [
    { id: "total", label: "Total" },
    { id: "squat", label: "Squat" },
    { id: "bench", label: "Bench" },
    { id: "deadlift", label: "Deadlift" },
  ],
  pagedSizes: ["small"],
  category: "Strength",
  route: "expand-club",
  render: (props) => <Club {...props} />,
};
