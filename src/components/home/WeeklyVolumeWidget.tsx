import { useEffect, useState } from "react";
import { getStrengthSnapshot, type StrengthSnapshot } from "../../lib/db/strengthData";
import { GROUP_ORDER, MUSCLE_GROUPS } from "../../lib/muscles";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

function k(lb: number): string {
  return lb >= 1000 ? `${(lb / 1000).toFixed(1)}k` : String(Math.round(lb));
}

interface Row {
  key: string;
  label: string;
  tonnage: number;
  hardSets: number;
}

function Bars({ rows, total, labelWidth, showTonnage }: { rows: Row[]; total: number; labelWidth: number; showTonnage: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.tonnage));
  return (
    <div className="wv__rows">
      {rows.map((r) => {
        const pct = Math.round((r.tonnage / total) * 100);
        return (
          <div key={r.key} className="wv__row">
            <span className="pw__label" style={{ width: labelWidth }}>
              {r.label}
            </span>
            <div className="pw__bar">
              <i style={{ width: `${(r.tonnage / max) * 100}%`, background: r.key === "untagged" ? "var(--text-disabled, #5a5a5e)" : "var(--accent)" }} />
            </div>
            <span className={`pw__label wv__val${showTonnage ? " wv__val--wide" : ""}`}>{showTonnage ? `${k(r.tonnage)} · ${pct}%` : `${pct}%`}</span>
          </div>
        );
      })}
    </div>
  );
}

function WeeklyVolume({ size }: WidgetRenderProps) {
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
  const { tonnage, hardSets } = snap.weekly;
  if (tonnage === 0) {
    return (
      <div className="pw">
        <span className="pw__label">Weekly volume</span>
        <span className="pw__none cw__empty">No weighted sets logged in the last 7 days.</span>
      </div>
    );
  }

  const { groups, untagged } = snap.weeklyByGroup;
  const tagged: Row[] = GROUP_ORDER.map((g) => ({ key: g, label: MUSCLE_GROUPS[g].label, ...groups[g] }))
    .filter((r) => r.tonnage > 0)
    .sort((a, b) => b.tonnage - a.tonnage);
  const all: Row[] = untagged.tonnage > 0 ? [...tagged, { key: "untagged", label: "Untagged", ...untagged }] : tagged;

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">Weekly volume</span>
        <div className="ww__total">
          {k(tonnage)}
          <span className="pw__label"> lb</span>
        </div>
        <span className="pw__label">tonnage, 7 days</span>
        <div className="ww__spacer" />
        <span className="wv__sets">
          {hardSets} <span className="pw__label">hard sets</span>
        </span>
      </div>
    );
  }

  if (size === "medium") {
    return (
      <div className="pw">
        <div className="fw__head">
          <span className="pw__label">Last 7 days · share of work</span>
          <span className="pw__label">{hardSets} hard sets</span>
        </div>
        <Bars rows={tagged.slice(0, 3)} total={tonnage} labelWidth={58} showTonnage={false} />
      </div>
    );
  }

  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Last 7 days</span>
        <span className="pw__label">{hardSets} hard sets (RPE 7+)</span>
      </div>
      <div className="ww__total wv__total">
        {Math.round(tonnage).toLocaleString()}
        <span className="pw__label"> lb tonnage</span>
      </div>
      <Bars rows={all} total={tonnage} labelWidth={62} showTonnage />
    </div>
  );
}

export const weeklyVolumeWidget: WidgetDefinition = {
  id: "weekly-volume",
  title: "Weekly volume",
  description: "Tonnage and hard sets over the last 7 days, with each muscle group's share of the work.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Training",
  route: "expand-weekly-volume",
  render: (props) => <WeeklyVolume {...props} />,
};
