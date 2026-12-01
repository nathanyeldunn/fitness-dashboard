import { useEffect, useState } from "react";
import { addDaysISO, diffDaysISO, todayISO } from "../../lib/dateUtils";
import { getCompletedTrainingDaysInRange } from "../../lib/db/calendar";
import { getExerciseHistoryIndex } from "../../lib/db/exerciseHistoryIndex";
import { getGoalSettings } from "../../lib/db/goals";
import { computeDailyTotals, getAllFoodLogEntries } from "../../lib/db/nutrition";
import { weekStartOf } from "../../lib/db/weekTraining";
import { getWeekTargets } from "../../lib/db/weekTargets";
import { MIN_SESSIONS, weekGoal, weekMinimum } from "../../lib/weekAdherence";
import { findPersonalRecords, proteinStreak, trainingWeekStreak, type PersonalRecord, type StreakResult } from "../../lib/streaks";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const WEEKS_BACK = 52;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Loaded {
  protein: StreakResult;
  training: StreakResult;
  prs: PersonalRecord[];
}

async function load(): Promise<Loaded> {
  const today = todayISO();
  const thisWeek = weekStartOf(today);
  const [goals, foodEntries, histories, targets] = await Promise.all([
    getGoalSettings(),
    getAllFoodLogEntries(),
    getExerciseHistoryIndex(),
    getWeekTargets(today),
  ]);
  const goalOf = (w: string) => weekGoal(targets, w, goals.workoutsPerWeekGoal);

  const byDate = new Map<string, typeof foodEntries>();
  for (const e of foodEntries) byDate.set(e.loggedDate, [...(byDate.get(e.loggedDate) ?? []), e]);
  const proteinByDate = new Map<string, number>();
  for (const [d, es] of byDate) proteinByDate.set(d, computeDailyTotals(es).protein);

  const weeks = Array.from({ length: WEEKS_BACK + 1 }, (_, i) => addDaysISO(thisWeek, -7 * i));
  const counts = await Promise.all(weeks.map((w) => getCompletedTrainingDaysInRange(w, addDaysISO(w, 6))));
  const countByWeek = new Map(weeks.map((w, i) => [w, counts[i]]));

  return {
    protein: proteinStreak(proteinByDate, goals.proteinGoalG, today),
    training: trainingWeekStreak(countByWeek, (w) => weekMinimum(goalOf(w)), thisWeek),
    prs: findPersonalRecords(histories),
  };
}

function shortDate(iso: string): string {
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
}

function ago(iso: string): string {
  const d = diffDaysISO(iso, todayISO());
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

function prLabel(p: PersonalRecord): string {
  return `${p.exercise} ${Math.round(p.weight)} x ${p.reps}`;
}

function Streak({ size }: WidgetRenderProps) {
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
  const { protein, training, prs } = data;

  if (size === "small") {
    return (
      <div className="pw">
        <span className="pw__label">Streak</span>
        <span className="ww__total mn__count">
          {protein.current}
          <span className="pw__label"> {protein.current === 1 ? "day" : "days"}</span>
        </span>
        <span className="pw__label">Protein goal hit</span>
        <div className="ww__spacer" />
        <span className="mn__lowest" style={{ color: "var(--accent)" }}>Best: {protein.best}</span>
      </div>
    );
  }

  const weeksText = (n: number) => `${n} ${n === 1 ? "week" : "weeks"}`;

  if (size === "medium") {
    const latest = prs[0];
    return (
      <div className="pw">
        <div className="fw__head">
          <span className="pw__label">Latest PR</span>
          {latest && <span className="pw__label">{ago(latest.date)}</span>}
        </div>
        {latest ? (
          <>
            <div className="sk__pr">{prLabel(latest)}</div>
            <div className="sk__up">est. 1RM {Math.round(latest.e1RM)}, up {Math.round(latest.e1RM - latest.previous)}</div>
          </>
        ) : (
          <span className="pw__none cw__empty">No PRs yet. A PR is a session that beats your earlier best estimated 1RM.</span>
        )}
        <div className="ww__spacer" />
        <div className="fw__head">
          <span className="pw__label">Training streak</span>
          <span className="sk__val">{weeksText(training.current)}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="pw">
      <div className="fw__head">
        <span className="pw__label">Streaks</span>
        <span className="pw__label">best {protein.best} d · {training.best} wk</span>
      </div>
      <div className="sk__pair">
        <div>
          <div className="ww__total">
            {protein.current}
            <span className="pw__label"> {protein.current === 1 ? "day" : "days"}</span>
          </div>
          <div className="pw__label">Protein goal</div>
        </div>
        <div className="sk__right">
          <div className="ww__total">
            {training.current}
            <span className="pw__label"> {training.current === 1 ? "wk" : "wks"}</span>
          </div>
          <div className="pw__label">{MIN_SESSIONS}+ sessions</div>
        </div>
      </div>
      <span className="pw__label sk__sub">Recent PRs</span>
      {prs.length === 0 ? (
        <span className="pw__none cw__empty">No PRs yet.</span>
      ) : (
        <div className="sk__list">
          {prs.slice(0, 4).map((p) => (
            <div key={`${p.exercise}-${p.date}`} className="sk__line">
              <span className="sk__name">{prLabel(p)}</span>
              <span className="pw__label">{shortDate(p.date)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export const streakWidget: WidgetDefinition = {
  id: "streak",
  title: "Streak and PRs",
  description: "Your protein-goal and training-week streaks, plus your latest estimated-1RM personal records.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Strength",
  route: "expand-streak",
  render: (props) => <Streak {...props} />,
};
