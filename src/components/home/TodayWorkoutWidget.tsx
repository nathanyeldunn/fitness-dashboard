import { useEffect, useState } from "react";
import { getLastPerformanceForExercise, type LastPerformance } from "../../lib/db/exerciseHistory";
import type { ExerciseRecord } from "../../lib/db/schema";
import { getTodayWorkout, startTodayWorkout, type TodayWorkout } from "../../lib/db/todayWorkout";
import { MethodTag, TargetDelta, loadTargets, num, targetReps, type Target } from "./targets";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

/** "3 × 8-10" from the parsed set/rep strings; whichever half is missing is simply omitted. */
export function setsReps(ex: ExerciseRecord): string {
  const sets = ex.workingSets?.trim();
  const reps = ex.reps?.trim();
  if (sets && reps) return `${sets} × ${reps}`;
  return sets || reps || "";
}

/** "225 × 5/5/4" when the weight was constant, else "225×5, 230×3". */
export function lastSummary(p: LastPerformance): string {
  const sets = p.sets;
  const w = sets[0]?.weight;
  if (sets.every((s) => s.weight === w)) {
    return `${w ?? ""} × ${sets.map((s) => s.reps ?? "–").join("/")}`.trim();
  }
  return sets.map((s) => `${s.weight ?? "–"}×${s.reps ?? "–"}`).join(", ");
}

/** The part of the label after "·" is the day's name; before it, "Day N". Same split the Calendar's Today card uses. */
export function splitLabel(w: TodayWorkout) {
  const [head, tail] = w.dayLabel.includes("·") ? w.dayLabel.split("·").map((s) => s.trim()) : [w.dayLabel, ""];
  return {
    name: tail || head,
    weekDay: [w.weekLabel, tail ? head : ""].filter(Boolean).join(", "),
  };
}

function TodayWorkout({ size, settings, openPlanDay, navigate }: WidgetRenderProps) {
  const showTargets = settings.targets !== "off";
  const [targets, setTargets] = useState<Map<string, Target>>(new Map());
  const [open, setOpen] = useState<string | null>(null);
  const [workout, setWorkout] = useState<TodayWorkout | null | undefined>(undefined);
  const [lastByExercise, setLast] = useState<Map<string, LastPerformance | null>>(new Map());

  useEffect(() => {
    let cancelled = false;
    void getTodayWorkout().then((w) => !cancelled && setWorkout(w));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (size !== "large" || !workout) return;
    let cancelled = false;
    void Promise.all(
      workout.exercises.map(async (e) => [e.id, await getLastPerformanceForExercise(e.name, workout.dayId)] as const),
    ).then((rows) => !cancelled && setLast(new Map(rows)));
    return () => {
      cancelled = true;
    };
  }, [size, workout]);

  useEffect(() => {
    if (size === "small" || !showTargets || !workout) return;
    let cancelled = false;
    void loadTargets(workout).then((rows) => !cancelled && setTargets(new Map(rows.map((t) => [t.id, t]))));
    return () => {
      cancelled = true;
    };
  }, [size, showTargets, workout]);

  if (workout === undefined) return null;
  const more = (
    <button type="button" className="tw__more" aria-label="More workout options" onClick={() => navigate("log-workout")}>
      ⋯
    </button>
  );
  if (workout === null) {
    return (
      <div className="tw">
        <div className="tw__top">
          <span className="tw__eyebrow">Today's workout</span>
          {more}
        </div>
        <p className="tw__empty">No plan scheduled</p>
      </div>
    );
  }

  const { name, weekDay } = splitLabel(workout);
  const logged = workout.state === "logged";
  const n = workout.exercises.length;

  async function start() {
    const dayId = await startTodayWorkout(workout as TodayWorkout);
    if (dayId) openPlanDay(dayId);
  }

  const button = (
    <button type="button" className="tw__start" onClick={() => void start()}>
      {logged ? "Open" : size === "large" ? "Start workout" : "Start"}
    </button>
  );

  if (size === "small") {
    return (
      <div className="tw">
        <div className="tw__top">
          <span className="tw__eyebrow">{logged ? "Logged today" : "Today"}</span>
          {more}
        </div>
        <strong className="tw__name">{name}</strong>
        <span className="tw__meta">
          {n} exercise{n === 1 ? "" : "s"}
        </span>
        {button}
      </div>
    );
  }

  const shown = size === "medium" ? workout.exercises.slice(0, 3) : workout.exercises;
  return (
    <div className="tw">
      <div className="tw__head">
        <div>
          <span className="tw__eyebrow">
            {[weekDay || (logged ? "Logged today" : "Today"), size === "medium" && n > 3 ? `${n} exercises` : ""]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <strong className="tw__name">{name}</strong>
        </div>
        <div className="tw__top">
          {size === "medium" && button}
          {more}
        </div>
      </div>
      <ul className={size === "large" ? "tw__list tw__list--scroll" : "tw__list"}>
        {shown.map((e) => {
          const last = lastByExercise.get(e.id);
          const t = showTargets ? targets.get(e.id) : undefined;
          const w = t?.prog.suggestion.weight ?? null;
          const isOpen = open === e.id;
          const targetEl = t && (
            <span>
              {w === null ? <span className="pw__label">no target</span> : <b className="tt__w">{num(w)}</b>}{" "}
              {size === "large" && w !== null && <span className="pw__label">{targetReps(t)}</span>} <TargetDelta t={t} />
            </span>
          );
          if (size === "medium") {
            return (
              <li key={e.id}>
                <div className="tw__row">
                  <span className="tw__ex">{e.name}</span>
                  <span className="tw__sr">
                    {setsReps(e)} {targetEl}
                  </span>
                </div>
              </li>
            );
          }
          const lastLine = last ? `Last: ${lastSummary(last)}` : "No history yet";
          if (!t) {
            return (
              <li key={e.id}>
                <div className="tw__row">
                  <span className="tw__ex">{e.name}</span>
                  <span className="tw__sr">{setsReps(e)}</span>
                </div>
                <span className="tw__last">{lastLine}</span>
              </li>
            );
          }
          return (
            <li key={e.id}>
              <button type="button" className="tt__btn tw__tbtn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                <span className="tw__tcol">
                  <span className="tw__row">
                    <span className="tw__ex">
                      {e.name} <MethodTag t={t} />
                      {t.prog.suggestion.flags.length > 0 && <span className="tt__flag"> ⚑</span>}
                    </span>
                    <span className="tw__sr">{setsReps(e)}</span>
                  </span>
                  <span className="tw__row tw__row--sub">
                    <span className="tw__last">{lastLine}</span>
                    {targetEl}
                  </span>
                </span>
              </button>
              {isOpen && (
                <div className="tt__why">
                  {t.prog.suggestion.derivation.map((line, i) => (
                    <div key={i}>{line}</div>
                  ))}
                  {t.prog.suggestion.flags.map((line, i) => (
                    <div key={`f${i}`} className="tt__why-flag">
                      {line}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {size === "large" && button}
    </div>
  );
}

export const todayWorkoutWidget: WidgetDefinition = {
  id: "today-workout",
  title: "Today's workout",
  description: "Next plan day with exercises, sets × reps, last-time performance and (optionally) suggested loads with the math on tap.",
  sizes: ["small", "medium", "large"],
  defaultSize: "medium",
  settings: [
    {
      key: "targets",
      label: "Show targets",
      options: [
        { value: "on", label: "On: suggested loads" },
        { value: "off", label: "Off: plan only" },
      ],
      default: "on",
    },
  ],
  category: "Training",
  route: "expand-today-workout",
  render: (props) => <TodayWorkout {...props} />,
};
