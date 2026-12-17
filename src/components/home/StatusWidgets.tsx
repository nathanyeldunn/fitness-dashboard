import { useEffect, useState } from "react";
import { fmtDuration } from "../../lib/dailyStatus/describe";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { getRecoveryEntriesInRange, hasEverLogged } from "../../lib/db/recovery";
import type { SleepEntryRecord } from "../../lib/db/schema";
import { getSleepEntry } from "../../lib/db/sleep";
import { subscribeHomeData } from "./dataBus";
import type { HomeRoute, WidgetDefinition, WidgetRenderProps } from "./types";

/** Reloads on mount and whenever any Home data changes. */
function useLive<T>(load: () => Promise<T>): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let cancelled = false;
    const run = () => void load().then((v) => !cancelled && setValue(v));
    run();
    const unsub = subscribeHomeData(run);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return value;
}

interface SleepState {
  entry: SleepEntryRecord | undefined;
  minH: number;
}
function Sleep({ size }: WidgetRenderProps) {
  const s = useLive<SleepState>(async () => {
    const [entry, goals] = await Promise.all([getSleepEntry(todayISO()), getGoalSettings()]);
    return { entry, minH: goals.sleepTargetMinH };
  });
  if (!s) return null;
  const { entry } = s;
  return (
    <div className="pw" style={{ justifyContent: "center", gap: 4 }}>
      <span className="pw__label">Sleep</span>
      {entry ? (
        <>
          <b style={{ fontSize: size === "small" ? 22 : 28 }}>{fmtDuration(entry.durationMin)}</b>
          <span className="pw__label">{entry.rested === null ? "No rested rating" : `Rested ${entry.rested}/10`}</span>
        </>
      ) : (
        <>
          <b style={{ fontSize: 18 }}>Log last night</b>
          <span className="pw__label">Target {s.minH}h+</span>
        </>
      )}
    </div>
  );
}

export const sleepWidget: WidgetDefinition = {
  id: "sleep",
  title: "Sleep",
  description: "Last night's sleep and how rested you felt. Tap to log.",
  sizes: ["small", "medium"],
  defaultSize: "small",
  category: "Body",
  route: "expand-recovery",
  render: (props) => <Sleep {...props} />,
};

interface RecoveryState {
  cardio: { days: number; goal: number; adopted: boolean };
  sauna: { days: number; goal: number; adopted: boolean };
}
function Recovery(_props: WidgetRenderProps) {
  const r = useLive<RecoveryState>(async () => {
    const today = todayISO();
    const [goals, entries, c, s] = await Promise.all([getGoalSettings(), getRecoveryEntriesInRange(addDaysISO(today, -6), today), hasEverLogged("cardio"), hasEverLogged("sauna")]);
    const days = (kind: "cardio" | "sauna", min: number) => entries.filter((e) => e.kind === kind && e.minutes >= min).length;
    return {
      cardio: { days: days("cardio", goals.cardioMinutesGoal), goal: goals.cardioDaysGoal, adopted: c },
      sauna: { days: days("sauna", goals.saunaMinutesGoal), goal: goals.saunaDaysGoal, adopted: s },
    };
  });
  if (!r) return null;
  const row = (label: string, m: RecoveryState["cardio"]) => (
    <div>
      <div className="pw__barhead">
        <span>{label}</span>
        <span>{m.adopted ? `${m.days}/${m.goal} days` : "Not started"}</span>
      </div>
      <div className="pw__bar">
        <i style={{ width: `${m.goal > 0 ? Math.min(100, (m.days / m.goal) * 100) : 0}%`, background: "var(--warning)" }} />
      </div>
    </div>
  );
  return (
    <div className="pw" style={{ justifyContent: "center" }}>
      <span className="pw__label" style={{ marginBottom: 6 }}>Recovery, last 7 days</span>
      <div className="pw__bars">
        {row("Cardio", r.cardio)}
        {row("Sauna", r.sauna)}
      </div>
    </div>
  );
}

export const recoveryWidget: WidgetDefinition = {
  id: "recovery",
  title: "Recovery",
  description: "Cardio and sauna days against your weekly goals. Tap to log.",
  sizes: ["small", "medium"],
  defaultSize: "small",
  category: "Body",
  route: "expand-recovery" as HomeRoute,
  render: (props) => <Recovery {...props} />,
};
