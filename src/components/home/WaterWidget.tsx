import { useCallback, useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { addWater, getWaterEntry } from "../../lib/db/water";
import type { WaterLogEntryRecord } from "../../lib/db/schema";
import { emitHomeDataChanged, subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const WATER = "#3b99fc";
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

  async function add(amount: number) {
    await addWater(today, amount);
    emitHomeDataChanged();
  }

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
        <button type="button" className="tw__start" onClick={() => void add(8)}>
          + 8 oz
        </button>
      </div>
    );
  }

  const presets = (
    <div className="ww__presets">
      {[8, 16, 32].map((n) => (
        <button key={n} type="button" className="pw__log ww__preset" onClick={() => void add(n)}>
          + {n}
        </button>
      ))}
    </div>
  );
  const head = (
    <div className="fw__head">
      {eyebrow}
      <span className="pw__label">{toGo > 0 ? `${r1(toGo)} oz to go` : "Goal reached"}</span>
    </div>
  );

  return (
    <div className="pw">
      {head}
      {total}
      {bar}
      <div className="ww__spacer" />
      {presets}
    </div>
  );
}

export const waterWidget: WidgetDefinition = {
  id: "water",
  title: "Water",
  description: "Today's water against your goal with quick-add buttons.",
  sizes: ["small", "medium"],
  defaultSize: "small",
  route: "nutrition",
  render: (props) => <Water {...props} />,
};
