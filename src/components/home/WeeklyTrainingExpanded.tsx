import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getCalendarDaysInRange } from "../../lib/db/calendar";
import { getCustomWorkoutsInRange } from "../../lib/db/customWorkouts";
import { getGoalSettings } from "../../lib/db/goals";
import { getWeekTargets } from "../../lib/db/weekTargets";
import { weekGoal, weekMinimum } from "../../lib/weekAdherence";
import { getWeekOverview, weekStartOf, type WeekDay } from "../../lib/db/weekTraining";
import { GoalSettingsForm } from "../GoalSettingsForm";
import { Sheet } from "../Sheet";
import { ExpandedShell } from "./ExpandedShell";

const AMBER = "var(--warning)";
const GREEN = "var(--chart-3)";
const BLUE = "var(--accent)";
const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
const HISTORY_WEEKS = 12;

function fmt(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

interface Props {
  onBack: () => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
}

/** Expanded view of the Weekly training widget: any week's sessions against the goal, plus 12 weeks of history. */
export function WeeklyTrainingExpanded({ onBack, onOpenWorkout }: Props) {
  const today = todayISO();
  const thisWeek = weekStartOf(today);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [days, setDays] = useState<WeekDay[]>([]);
  const [goal, setGoal] = useState(5);
  const [targets, setTargets] = useState<Record<string, number>>({});
  const [history, setHistory] = useState<{ start: string; count: number }[]>([]);
  const [version, setVersion] = useState(0);
  const [goalsOpen, setGoalsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const g = await getGoalSettings();
      const t = await getWeekTargets(todayISO());
      const week = await getWeekOverview(weekStart);
      const starts = Array.from({ length: HISTORY_WEEKS }, (_, i) => addDaysISO(thisWeek, -7 * (HISTORY_WEEKS - 1 - i)));
      const hist = await Promise.all(
        starts.map(async (start) => {
          const ov = await getWeekOverview(start);
          return { start, count: ov.filter((d) => d.state === "done").length };
        }),
      );
      if (cancelled) return;
      setGoal(g.workoutsPerWeekGoal);
      setTargets(t);
      setDays(week);
      setHistory(hist);
    })();
    return () => {
      cancelled = true;
    };
  }, [weekStart, thisWeek, version]);

  const done = days.filter((d) => d.state === "done").length;
  const target = weekGoal(targets, weekStart, goal);
  const MIN_SESSIONS = weekMinimum(target);
  const color = done >= target ? GREEN : done >= MIN_SESSIONS ? BLUE : AMBER;
  const note =
    done >= target ? "Goal reached" : done >= MIN_SESSIONS ? `${target - done} more to hit goal` : `${MIN_SESSIONS - done} more to hit minimum`;
  const isCurrent = weekStart === thisWeek;
  const barMax = Math.max(target, ...history.map((h) => Math.max(h.count, weekGoal(targets, h.start, goal))), 1);
  const avg = history.length > 0 ? history.reduce((n, h) => n + h.count, 0) / history.length : 0;
  const atGoal = history.filter((h) => h.count >= weekGoal(targets, h.start, goal)).length;

  async function openDay(d: WeekDay) {
    if (d.state !== "done") return;
    const [cal, customs] = await Promise.all([getCalendarDaysInRange(d.date, d.date), getCustomWorkoutsInRange(d.date, d.date)]);
    const c = cal.find((x) => x.status === "completed");
    if (c) return onOpenWorkout({ dayId: c.dayId, customWorkoutId: null });
    const w = customs.find((x) => x.status === "completed");
    if (w) onOpenWorkout({ dayId: null, customWorkoutId: w.id });
  }

  return (
    <ExpandedShell title="Weekly training" onBack={onBack}>
      <div className="expanded__body">
        <div className="wte__stepper">
          <button type="button" className="expanded__linkrow" aria-label="Previous week" onClick={() => setWeekStart(addDaysISO(weekStart, -7))}>
            ‹
          </button>
          <div>
            <div>{isCurrent ? "This week" : weekStart === addDaysISO(thisWeek, -7) ? "Last week" : "Week of " + fmt(weekStart)}</div>
            <div className="muted">
              {fmt(weekStart)} – {fmt(addDaysISO(weekStart, 6))}
            </div>
          </div>
          <button type="button" className="expanded__linkrow" aria-label="Next week" onClick={() => setWeekStart(addDaysISO(weekStart, 7))}>
            ›
          </button>
        </div>

        <section className="expanded__card">
          <span className="muted">Sessions</span>
          <div className="wte__big">
            {done} <span className="muted">/ {target}</span>
          </div>
          <div className="pw__bar wte__bar">
            <i style={{ width: `${Math.min(100, (done / target) * 100)}%`, background: color }} />
            <b style={{ left: `${Math.min(100, (MIN_SESSIONS / target) * 100)}%` }} />
          </div>
          <div className="expanded__row muted">
            <span>Min {MIN_SESSIONS}</span>
            <span style={{ color }}>{note}</span>
          </div>
        </section>

        <section className="expanded__card">
          {days.map((d) => {
            const cls = [
              "twk__dot",
              d.state === "done" && "twk__dot--done",
              d.state === "done" && d.outcome === "newMax" && "twk__dot--new",
              d.state === "done" && d.outcome === "noImprovement" && "twk__dot--failed",
              d.state === "rest" && "twk__dot--rest",
              d.date === today && "twk__dot--today",
            ]
              .filter(Boolean)
              .join(" ");
            const status =
              d.date === today && d.state !== "done"
                ? "today"
                : d.state === "done"
                  ? d.outcome === "newMax"
                    ? "new 1RM ›"
                    : d.outcome === "noImprovement"
                      ? "1RM, no gain ›"
                      : "Open ›"
                  : d.state === "rest"
                    ? "rest day"
                    : d.state === "planned"
                      ? "planned"
                      : "";
            return (
              <button key={d.date} type="button" className="expanded__row expanded__linkrow wte__row" onClick={() => void openDay(d)}>
                <span className="wte__lead">
                  <span className={cls}>{LETTERS[d.weekday]}</span>
                  <span className={d.name ? "" : "muted"}>{d.name || "Open"}</span>
                </span>
                <span className="muted" style={d.date === today ? { color: BLUE } : undefined}>
                  {status}
                </span>
              </button>
            );
          })}
        </section>
        <span className="muted wte__key">Blue done · orange new 1RM · red no gain · grey rest</span>

        <section className="expanded__card">
          <div className="expanded__row">
            <h3>Last {HISTORY_WEEKS} weeks</h3>
          </div>
          <div className="pe__chart" aria-label="Sessions per week">
            <span className="pe__goal" style={{ bottom: `${(MIN_SESSIONS / barMax) * 100}%` }} />
            <span className="pe__goal wte__goalline" style={{ bottom: `${(target / barMax) * 100}%` }} />
            {history.map((h) => (
              <button key={h.start} type="button" className="pe__col wte__col" aria-label={`Week of ${fmt(h.start)}: ${h.count} sessions`} onClick={() => setWeekStart(h.start)}>
                <i
                  className="pe__bar"
                  style={{
                    height: `${(h.count / barMax) * 100}%`,
                    background: h.count >= weekGoal(targets, h.start, goal) ? GREEN : h.count >= weekMinimum(weekGoal(targets, h.start, goal)) ? "color-mix(in srgb, var(--accent) 55%, transparent)" : AMBER,
                    outline: h.start === weekStart ? "2px solid var(--text)" : undefined,
                  }}
                />
              </button>
            ))}
          </div>
          <div className="expanded__row muted pe__axis">
            <span>{history[0] && fmt(history[0].start)}</span>
            <span>Min {MIN_SESSIONS} · {isCurrent ? "this week" : "selected week"} {target}</span>
            <span>{history.length > 0 && fmt(history[history.length - 1].start)}</span>
          </div>
        </section>

        <div className="wte__stats">
          <section className="expanded__card">
            <span className="muted">Avg / week</span>
            <div className="wte__stat">{avg.toFixed(1)}</div>
          </section>
          <section className="expanded__card">
            <span className="muted">Full weeks</span>
            <div className="wte__stat">
              {atGoal} of {HISTORY_WEEKS}
            </div>
          </section>
        </div>

        <section className="expanded__card">
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => setGoalsOpen(true)}>
            <span>Goal without a plan week: {goal} sessions</span>
            <span className="muted">Edit ›</span>
          </button>
        </section>
      </div>

      {goalsOpen && (
        <Sheet
          onClose={() => {
            setGoalsOpen(false);
            setVersion((v) => v + 1);
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>Goals</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setGoalsOpen(false);
                setVersion((v) => v + 1);
              }}
            >
              Done
            </button>
          </div>
          <GoalSettingsForm />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
