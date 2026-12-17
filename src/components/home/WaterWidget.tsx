import { useCallback, useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { getWaterEntry } from "../../lib/db/water";
import type { WaterLogEntryRecord } from "../../lib/db/schema";
import { subscribeHomeData } from "./dataBus";
import { ProgressRing } from "./ProgressRing";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const WATER = "var(--accent)";
const r1 = (n: number) => Math.round(n * 10) / 10;

interface State {
  water: WaterLogEntryRecord | undefined;
  goalOz: number;
}

function Water({ size }: WidgetRenderProps) {
  const [state, setState] = useState<State | null>(null);
  const today = todayISO();

  const load = useCallback(async () => {
    const [water, goals] = await Promise.all([getWaterEntry(today), getGoalSettings()]);
    setState({ water, goalOz: goals.waterGoalGal * 128 });
  }, [today]);

  useEffect(() => {
    void load();
    return subscribeHomeData(() => void load());
  }, [load]);

  if (!state) return null;
  const { water, goalOz } = state;
  const oz = water?.ounces ?? 0;
  const pct = goalOz > 0 ? Math.min(100, (oz / goalOz) * 100) : 0;
  const toGo = Math.max(0, goalOz - oz);

  const total = (
    <div className="ww__total">
      {r1(oz)}
      <span className="pw__label"> / {r1(goalOz)} oz</span>
    </div>
  );
  const bar = (
    <div className="pw__bar">
      <i style={{ width: `${pct}%`, background: WATER }} />
    </div>
  );
  const eyebrow = <span className="pw__label">Water</span>;

  if (size === "small") {
    return (
      <div className="pw">
        {eyebrow}
        {total}
        {bar}
        <span className="pw__label ww__togo">{toGo > 0 ? `${r1(toGo)} oz to go` : "Goal reached"}</span>
      </div>
    );
  }

  return (
    <div className="pw pw--row">
      <ProgressRing size={92} fraction={goalOz > 0 ? oz / goalOz : 0} color={WATER}>
        <b className="pw__ring-value">{r1(oz)}</b>
        <span className="pw__ring-sub">of {r1(goalOz)} oz</span>
      </ProgressRing>
      <div className="pw__bars">
        {eyebrow}
        <span className="ww__total">{toGo > 0 ? `${r1(toGo)} oz to go` : "Goal reached"}</span>
        {bar}
      </div>
    </div>
  );
}

export const waterWidget: WidgetDefinition = {
  id: "water",
  title: "Water",
  description: "Today's water against your goal. Tap to add water.",
  sizes: ["small", "medium"],
  defaultSize: "small",
  category: "Nutrition",
  route: "expand-water",
  render: (props) => <Water {...props} />,
};
