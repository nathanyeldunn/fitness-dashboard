import { useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { getWeekOverview, weekStartOf, type WeekDay } from "../../lib/db/weekTraining";
import { getWeekTargets } from "../../lib/db/weekTargets";
import { weekGoal, weekMinimum } from "../../lib/weekAdherence";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const AMBER = "var(--warning)";
const GREEN = "var(--chart-3)";
const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface State {
  days: WeekDay[];
  goal: number;
}

function Dot({ day, today }: { day: WeekDay; today: string }) {
  const cls = [
    "twk__dot",
    day.state === "done" && "twk__dot--done",
    day.state === "done" && day.outcome === "newMax" && "twk__dot--new",
    day.state === "done" && day.outcome === "noImprovement" && "twk__dot--failed",
    day.state === "rest" && "twk__dot--rest",
    day.date === today && "twk__dot--today",
  ]
    .filter(Boolean)
    .join(" ");
  return <span className={cls}>{LETTERS[day.weekday]}</span>;
}

function WeeklyTraining({ size }: WidgetRenderProps) {
  const [state, setState] = useState<State | null>(null);
  const today = todayISO();

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const start = weekStartOf(today);
      const [days, goals, targets] = await Promise.all([getWeekOverview(start), getGoalSettings(), getWeekTargets(today)]);
      if (!cancelled) setState({ days, goal: weekGoal(targets, start, goals.workoutsPerWeekGoal) });
    };
    void load();
    const unsub = subscribeHomeData(() => void load());
    return () => {
      cancelled = true;
      unsub();
    };
  }, [today]);

  if (!state) return null;
  const { days, goal } = state;
  const done = days.filter((d) => d.state === "done").length;
  const target = goal;
  const MIN_SESSIONS = weekMinimum(target);
  const pct = Math.min(100, (done / target) * 100);
  const color = done >= target ? GREEN : done >= MIN_SESSIONS ? "var(--accent)" : AMBER;
  const note =
    done >= target ? "Goal reached" : done >= MIN_SESSIONS ? `${target - done} more to hit goal` : `${MIN_SESSIONS - done} more to hit minimum`;
  const noteColor = done >= target ? GREEN : done >= MIN_SESSIONS ? "var(--accent)" : AMBER;
  const bar = (
    <div className="pw__bar">
      <i style={{ width: `${pct}%`, background: color }} />
    </div>
  );

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">This week</span>
        <div className="ww__total">
          {done}
          <span className="pw__label"> / {target}</span>
        </div>
        <span className="pw__label">Min {MIN_SESSIONS} · goal {target}</span>
        <div className="twk__foot">{bar}</div>
      </div>
    );
  }

  const head = (
    <div className="fw__head">
      <span className="pw__label">This week</span>
      <span className="twk__note" style={{ color: noteColor }}>
        {note}
      </span>
    </div>
  );
  const total = (
    <div className="ww__total twk__total">
      {done}
      <span className="pw__label"> / {target} sessions</span>
    </div>
  );

  if (size === "medium") {
    return (
      <div className="pw">
        {head}
        {total}
        <div className="twk__dots">
          {days.map((d) => (
            <Dot key={d.date} day={d} today={today} />
          ))}
        </div>
        <span className="pw__label twk__key">Blue done · orange new 1RM · red no gain · grey rest</span>
      </div>
    );
  }

  return (
    <div className="pw">
      {head}
      {total}
      {bar}
      <ul className="sw__list twk__list">
        {days.map((d) => (
          <li key={d.date} className="twk__row">
            <Dot day={d} today={today} />
            <span className={d.name ? "" : "pw__label"}>{d.name || WEEKDAYS[d.weekday]}</span>
            <span className="pw__label twk__status" style={d.date === today ? { color: "var(--accent)" } : undefined}>
              {d.date === today ? "today" : d.state === "done" ? (d.outcome === "newMax" ? "new 1RM" : d.outcome === "noImprovement" ? "1RM, no gain" : "done") : d.state === "rest" ? "rest day" : WEEKDAYS[d.weekday]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export const weeklyTrainingWidget: WidgetDefinition = {
  id: "weekly-training",
  title: "Weekly training",
  description: "Sessions done this week against your plan week, with a dot for each day.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Training",
  route: "expand-weekly-training",
  render: (props) => <WeeklyTraining {...props} />,
};
