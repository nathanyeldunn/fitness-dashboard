import { useEffect, useState } from "react";
import { addDaysISO, diffDaysISO, todayISO } from "../../lib/dateUtils";
import { getCompletedTrainingDaysInRange } from "../../lib/db/calendar";
import { getExerciseHistoryIndex } from "../../lib/db/exerciseHistoryIndex";
import { getGoalSettings } from "../../lib/db/goals";
import { computeDailyTotals, getAllFoodLogEntries } from "../../lib/db/nutrition";
import { weekStartOf } from "../../lib/db/weekTraining";
import { getWeekTargets } from "../../lib/db/weekTargets";
import { MIN_SESSIONS, weekGoal, weekMinimum } from "../../lib/weekAdherence";
import { strictLiftFromName } from "../../lib/strength";
import { findPersonalRecords, proteinStreak, trainingWeekStreak, type PersonalRecord, type StreakResult } from "../../lib/streaks";
import { ExpandedShell } from "./ExpandedShell";

const DAYS_SHOWN = 14;
const WEEKS_SHOWN = 12;
const WEEKS_BACK = 52;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Loaded {
  protein: StreakResult;
  training: StreakResult;
  proteinGoal: number;
  /** Weeks among those shown that met their whole plan week. */
  fullWeeks: number;
  /** Oldest first. */
  proteinDays: { date: string; hit: boolean }[];
  trainingWeeks: { start: string; hit: boolean; full: boolean; count: number }[];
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

  const goal = goals.proteinGoalG;
  const trainingWeeks = Array.from({ length: WEEKS_SHOWN }, (_, i) => {
    const start = addDaysISO(thisWeek, -7 * (WEEKS_SHOWN - 1 - i));
    const count = countByWeek.get(start) ?? 0;
    return { start, count, hit: count >= weekMinimum(goalOf(start)), full: count >= goalOf(start) };
  });
  return {
    protein: proteinStreak(proteinByDate, goal, today),
    training: trainingWeekStreak(countByWeek, (w) => weekMinimum(goalOf(w)), thisWeek),
    proteinGoal: goal,
    fullWeeks: trainingWeeks.filter((w) => w.full).length,
    proteinDays: Array.from({ length: DAYS_SHOWN }, (_, i) => {
      const date = addDaysISO(today, -(DAYS_SHOWN - 1 - i));
      return { date, hit: goal > 0 && (proteinByDate.get(date) ?? 0) >= goal };
    }),
    trainingWeeks,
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
  if (d < 7) return `${d} days ago`;
  return shortDate(iso);
}

/** Expanded view of the Streak and PRs widget: protein-goal and training-week streaks with recent history, and every personal record. */
export function StreakExpanded({ onBack }: { onBack: () => void }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [bigFour, setBigFour] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void load().then((d) => !cancelled && setData(d));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data) return <ExpandedShell title="Streak and PRs" onBack={onBack}>{null}</ExpandedShell>;

  const { protein, training, prs } = data;
  const shown = bigFour ? prs.filter((p) => strictLiftFromName(p.exercise) !== null) : prs;
  const unit = (n: number, one: string, many: string) => (n === 1 ? one : many);

  return (
    <ExpandedShell title="Streak and PRs" onBack={onBack}>
      <div className="expanded__body">
        <div className="wte__stats">
          <section className="expanded__card">
            <span className="muted">Protein goal</span>
            <b className="wve__big">
              {protein.current} <span className="muted ske__unit">{unit(protein.current, "day", "days")}</span>
            </b>
            <span className="muted mne__note">Best {protein.best} · goal {Math.round(data.proteinGoal)} g</span>
          </section>
          <section className="expanded__card">
            <span className="muted">Training weeks</span>
            <b className="wve__big">
              {training.current} <span className="muted ske__unit">{unit(training.current, "wk", "wks")}</span>
            </b>
            <span className="muted mne__note">Best {training.best} · {MIN_SESSIONS}+ sessions</span>
          </section>
        </div>

        <section className="expanded__card">
          <div className="expanded__row">
            <span className="muted">Protein, last {DAYS_SHOWN} days</span>
            <span className="muted mne__note">goal hit = green</span>
          </div>
          <div className="ske__strip">
            {data.proteinDays.map((d) => (
              <i key={d.date} className={d.hit ? "ske__cell ske__cell--hit" : "ske__cell"} title={`${shortDate(d.date)}${d.hit ? ": goal hit" : ""}`} />
            ))}
          </div>
          <div className="expanded__row">
            <span className="muted">Training, last {WEEKS_SHOWN} weeks</span>
            <span className="muted mne__note">
              full = blue · {MIN_SESSIONS}+ = faded · {data.fullWeeks} full
            </span>
          </div>
          <div className="ske__strip">
            {data.trainingWeeks.map((w) => (
              <i
                key={w.start}
                className={w.hit ? "ske__cell ske__cell--train" : "ske__cell"}
                style={w.hit && !w.full ? { opacity: 0.45 } : undefined} title={`Week of ${shortDate(w.start)}: ${w.count} sessions`} />
            ))}
          </div>
        </section>

        <section className="expanded__card">
          <span className="muted mne__note">
            Today counts once you reach the protein goal. Until then your streak is yesterday's run and isn't broken until the day ends. A day with nothing logged breaks a protein streak. A training week keeps the streak at {MIN_SESSIONS} sessions, and is full when it reaches that week's plan.
          </span>
        </section>

        <div className="bwe__chips">
          <button type="button" className={!bigFour ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setBigFour(false)}>
            All lifts
          </button>
          <button type="button" className={bigFour ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setBigFour(true)}>
            Big 4
          </button>
        </div>

        <section className="expanded__card">
          <div className="expanded__row">
            <b>Personal records</b>
            <span className="muted">{shown.length} total</span>
          </div>
          {shown.length === 0 ? (
            <span className="muted">{prs.length === 0 ? "No PRs yet. A PR is a session that beats your earlier best estimated 1RM." : "No PRs on the Big 4 yet."}</span>
          ) : (
            shown.map((p) => (
              <div key={`${p.exercise}-${p.date}`} className="ske__pr">
                <div>
                  <div>
                    {p.exercise} {Math.round(p.weight)} x {p.reps}
                  </div>
                  <div className="muted mne__note">
                    est. 1RM {Math.round(p.e1RM)}, up {Math.round(p.e1RM - p.previous)}
                  </div>
                </div>
                <span className="muted mne__note">{ago(p.date)}</span>
              </div>
            ))
          )}
        </section>

        <section className="expanded__card">
          <span className="muted mne__note">A PR is a session whose best estimated 1RM beats every earlier session of that exercise. A first session is a baseline, not a PR.</span>
        </section>
      </div>
    </ExpandedShell>
  );
}
