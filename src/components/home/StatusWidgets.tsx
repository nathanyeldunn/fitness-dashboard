import { useEffect, useState } from "react";
import { computeDailyStatus } from "../../lib/dailyStatus/compute";
import { fmtDuration } from "../../lib/dailyStatus/describe";
import type { NextAction } from "../../lib/dailyStatus/nextAction";
import type { DailyStatus } from "../../lib/dailyStatus/types";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getDailyStatusInputs } from "../../lib/db/dailyStatusInputs";
import { getNextAction } from "../../lib/db/nextActionData";
import { getGoalSettings } from "../../lib/db/goals";
import { getRecoveryEntriesInRange, hasEverLogged } from "../../lib/db/recovery";
import type { SleepEntryRecord } from "../../lib/db/schema";
import { getSleepEntry } from "../../lib/db/sleep";
import { subscribeHomeData } from "./dataBus";
import { ProgressRing } from "./ProgressRing";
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

function DailyStatus({ size }: WidgetRenderProps) {
  const status = useLive<DailyStatus>(async () => computeDailyStatus(await getDailyStatusInputs(todayISO())));
  if (!status) return null;
  const final = status.final === null ? null : Math.round(status.final);
  const note = final === null ? "Not enough data yet" : status.presentCount < 6 ? `Based on ${status.presentCount} of 6` : "Based on all 6";
  const ring = (px: number) => (
    <ProgressRing size={px} fraction={(final ?? 0) / 100} color="var(--accent)" strokeWidth={px > 100 ? 11 : 9}>
      <b className="pw__ring-value" style={{ fontSize: px > 100 ? 30 : 22 }}>{final ?? "—"}</b>
    </ProgressRing>
  );
  if (size === "small") {
    return (
      <div className="pw pw--center">
        {ring(96)}
        <span className="pw__label">{status.label ?? "Daily status"}</span>
      </div>
    );
  }
  return (
    <div className="pw pw--row">
      {ring(104)}
      <div className="pw__bars">
        <b style={{ fontSize: 16 }}>Daily status{status.label ? ` · ${status.label}` : ""}</b>
        <span className="pw__label">{note}</span>
        {status.capped && <span className="pw__label" style={{ color: "var(--warning)" }}>Capped at 70</span>}
      </div>
    </div>
  );
}

export const dailyStatusWidget: WidgetDefinition = {
  id: "daily-status",
  title: "Daily status",
  description: "Your 0-100 score for today. Tap for what built it.",
  sizes: ["small", "medium"],
  defaultSize: "medium",
  category: "Status",
  route: "expand-daily-status",
  render: (props) => <DailyStatus {...props} />,
};

const ACTION_ROUTE: Record<string, HomeRoute> = {
  "expand-recovery": "expand-recovery",
  "log-food": "log-food",
  "expand-today-workout": "expand-today-workout",
  "expand-bodyweight": "expand-bodyweight",
  "expand-water": "expand-water",
};

function NextActionTile(_props: WidgetRenderProps) {
  const action = useLive<NextAction>(getNextAction);
  if (!action) return null;
  return (
    <div className="pw" style={{ justifyContent: "center", gap: 4 }}>
      <span className="pw__label">Next</span>
      <b style={{ fontSize: 18 }}>{action.title}</b>
      {action.route && <span className="pw__label" style={{ color: "var(--accent)" }}>Open ›</span>}
    </div>
  );
}

export const nextActionWidget: WidgetDefinition = {
  id: "next-action",
  title: "Next action",
  description: "The one thing most worth doing right now: log sleep, protein, a workout, your weight, and so on.",
  sizes: ["medium"],
  defaultSize: "medium",
  category: "Status",
  route: "expand-daily-status",
  // Tapping goes to the view that completes the action; "on track" opens the score details.
  resolveRoute: async () => ACTION_ROUTE[(await getNextAction()).route ?? ""] ?? "expand-daily-status",
  render: (props) => <NextActionTile {...props} />,
};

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
