import { useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { computeMicronutrientRollup, getDriProfile } from "../../lib/db/micronutrientRollup";
import { getLogEntriesForDate } from "../../lib/db/nutrition";
import { getSupplementLogEntriesForDate } from "../../lib/db/supplements";
import { computeMicroGaps, type GapTier, type MicroGaps } from "../../lib/micronutrientGaps";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

interface Loaded {
  gaps: MicroGaps;
  hasProfile: boolean;
  hasData: boolean;
}

const TIER_COLOR: Record<GapTier, string> = {
  met: "var(--success)",
  near: "var(--caution)",
  low: "var(--warning)",
  "very-low": "var(--danger)",
};

async function load(): Promise<Loaded> {
  const date = todayISO();
  const [entries, supplements, profile] = await Promise.all([getLogEntriesForDate(date), getSupplementLogEntriesForDate(date), getDriProfile(date)]);
  const rows = computeMicronutrientRollup(entries, profile, supplements);
  return { gaps: computeMicroGaps(rows, entries.length), hasProfile: !!profile, hasData: entries.length + supplements.length > 0 };
}

function pctText(percent: number, lowerBound: boolean): string {
  return `${Math.round(percent * 100)}%${lowerBound ? "*" : ""}`;
}

function Note({ children }: { children: string }) {
  return (
    <div className="pw">
      <span className="pw__label">Micronutrients</span>
      <span className="pw__none cw__empty">{children}</span>
    </div>
  );
}

function Micronutrients({ size }: WidgetRenderProps) {
  const [data, setData] = useState<Loaded | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = () => void load().then((d) => !cancelled && setData(d));
    run();
    const unsub = subscribeHomeData(run);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!data) return null;
  if (!data.hasProfile) return <Note>Set your sex and birthday in the TDEE settings to see targets.</Note>;
  if (!data.hasData) return <Note>Nothing logged yet today.</Note>;

  const { rows, belowCount, sodium } = data.gaps;
  const lowest = rows[0];

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">Micronutrients</span>
        <span className="ww__total mn__count">{belowCount}</span>
        <span className="pw__label">below target today</span>
        <div className="ww__spacer" />
        {belowCount === 0 ? (
          <span className="mn__lowest" style={{ color: "var(--success)" }}>All targets met</span>
        ) : (
          <span className="mn__lowest" style={{ color: TIER_COLOR[lowest.tier] }}>Lowest: {lowest.label.toLowerCase()}</span>
        )}
      </div>
    );
  }

  const Bars = ({ list, labelWidth }: { list: typeof rows; labelWidth: number }) => (
    <div className="wv__rows">
      {list.map((r) => (
        <div key={r.key} className="wv__row">
          <span className="pw__label" style={{ width: labelWidth }}>{r.label}</span>
          <div className="pw__bar">
            <i style={{ width: `${Math.min(100, r.percent * 100)}%`, background: TIER_COLOR[r.tier] }} />
          </div>
          <span className="pw__label mn__pct">{pctText(r.percent, r.lowerBound)}</span>
        </div>
      ))}
    </div>
  );

  if (size === "medium") {
    return (
      <div className="pw">
        <div className="fw__head">
          <span className="pw__label">Biggest gaps today</span>
          <span className="pw__label">{belowCount} low</span>
        </div>
        <Bars list={rows.slice(0, 3)} labelWidth={72} />
      </div>
    );
  }

  const hasStar = rows.some((r) => r.lowerBound) || !!sodium?.lowerBound;
  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Micronutrients vs. daily target</span>
        <span className="pw__label">{belowCount} low</span>
      </div>
      <div className="mn__scroll">
        <Bars list={rows} labelWidth={72} />
        {sodium && (
          <div className="wv__row mn__sodium">
            <span className="pw__label" style={{ width: 72 }}>Sodium</span>
            <div className="pw__bar">
              <i style={{ width: `${Math.min(100, sodium.percentOfCap * 100)}%`, background: sodium.over ? "var(--danger)" : "var(--text-muted)" }} />
            </div>
            <span className="pw__label mn__pct" style={sodium.over ? { color: "var(--danger)" } : undefined}>
              {sodium.over ? "over cap" : "of cap"}
              {sodium.lowerBound ? "*" : ""}
            </span>
          </div>
        )}
      </div>
      <span className="pw__label mn__foot">Sorted lowest first{hasStar ? " · * some foods have no data" : ""}</span>
    </div>
  );
}

export const micronutrientsWidget: WidgetDefinition = {
  id: "micronutrients",
  title: "Micronutrients",
  description: "Today's vitamins and minerals against your daily targets, with the biggest gaps first.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Nutrition",
  route: "expand-micronutrients",
  render: (props) => <Micronutrients {...props} />,
};
