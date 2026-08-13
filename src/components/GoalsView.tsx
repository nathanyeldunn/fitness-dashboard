import { useEffect, useState } from "react";
import { getGoalSettings, updateGoalSettings } from "../lib/db/goals";
import { computeDailyTotals, getLogEntriesForDate } from "../lib/db/nutrition";
import { getWaterEntry } from "../lib/db/water";
import { getCompletedTrainingDaysInRange } from "../lib/db/calendar";
import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import type { GoalSettingsRecord } from "../lib/db/schema";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface GoalCardProps {
  label: string;
  actual: string;
  target: string;
  pct: number;
}

function GoalCard({ label, actual, target, pct }: GoalCardProps) {
  const met = pct >= 100;
  return (
    <div className="goal-card">
      <div className="goal-card__label">{label}</div>
      <div className={`goal-card__actual ${met ? "goal-card__actual--met" : ""}`}>{actual}</div>
      <div className="muted">of {target}</div>
      <div className="goal-card__bar">
        <div className="goal-card__bar-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function GoalsView() {
  const [goals, setGoals] = useState<GoalSettingsRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [proteinInput, setProteinInput] = useState("");
  const [waterInput, setWaterInput] = useState("");
  const [workoutsInput, setWorkoutsInput] = useState("");

  const [proteinToday, setProteinToday] = useState(0);
  const [carbsToday, setCarbsToday] = useState(0);
  const [fatToday, setFatToday] = useState(0);
  const [waterOzToday, setWaterOzToday] = useState(0);
  const [workoutsThisWeek, setWorkoutsThisWeek] = useState(0);

  async function refresh() {
    const today = todayISO();
    const weekStart = addDaysISO(today, -weekdayOfISO(today));
    const weekEnd = addDaysISO(weekStart, 6);

    const [g, entries, water, workoutCount] = await Promise.all([
      getGoalSettings(),
      getLogEntriesForDate(today),
      getWaterEntry(today),
      getCompletedTrainingDaysInRange(weekStart, weekEnd),
    ]);

    setGoals(g);
    setProteinInput(String(g.proteinGoalG));
    setWaterInput(String(g.waterGoalGal));
    setWorkoutsInput(String(g.workoutsPerWeekGoal));

    const totals = computeDailyTotals(entries);
    setProteinToday(totals.protein);
    setCarbsToday(totals.carbs);
    setFatToday(totals.fat);
    setWaterOzToday(water?.ounces ?? 0);
    setWorkoutsThisWeek(workoutCount);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleSaveGoals() {
    const protein = parseFloat(proteinInput);
    const water = parseFloat(waterInput);
    const workouts = parseFloat(workoutsInput);
    if (!Number.isFinite(protein) || protein <= 0) return;
    if (!Number.isFinite(water) || water <= 0) return;
    if (!Number.isFinite(workouts) || workouts <= 0) return;
    await updateGoalSettings({ proteinGoalG: protein, waterGoalGal: water, workoutsPerWeekGoal: workouts });
    setEditing(false);
    await refresh();
  }

  if (!goals) return <p className="muted">Loading...</p>;

  const waterGoalOz = goals.waterGoalGal * 128;
  const proteinPct = goals.proteinGoalG > 0 ? Math.min(100, Math.round((proteinToday / goals.proteinGoalG) * 100)) : 0;
  const waterPct = waterGoalOz > 0 ? Math.min(100, Math.round((waterOzToday / waterGoalOz) * 100)) : 0;
  const workoutsPct =
    goals.workoutsPerWeekGoal > 0 ? Math.min(100, Math.round((workoutsThisWeek / goals.workoutsPerWeekGoal) * 100)) : 0;

  return (
    <div className="goals-view">
      <div className="goals-view__header">
        <h2>Goals</h2>
        <button type="button" className="link-button" onClick={() => setEditing((v) => !v)}>
          {editing ? "Cancel" : "Edit targets"}
        </button>
      </div>

      {editing && (
        <div className="goals-view__edit">
          <label>
            Protein goal (g/day)
            <input type="number" min="0" step="1" value={proteinInput} onChange={(e) => setProteinInput(e.target.value)} />
          </label>
          <label>
            Water goal (gal/day)
            <input type="number" min="0" step="0.25" value={waterInput} onChange={(e) => setWaterInput(e.target.value)} />
          </label>
          <label>
            Workouts goal (per week)
            <input
              type="number"
              min="0"
              step="1"
              value={workoutsInput}
              onChange={(e) => setWorkoutsInput(e.target.value)}
            />
          </label>
          <button type="button" className="primary" onClick={() => void handleSaveGoals()}>
            Save targets
          </button>
        </div>
      )}

      <div className="goals-view__cards">
        <GoalCard label="Protein today" actual={`${round1(proteinToday)}g`} target={`${goals.proteinGoalG}g`} pct={proteinPct} />
        <GoalCard
          label="Water today"
          actual={`${round1(waterOzToday)} oz`}
          target={`${round1(waterGoalOz)} oz (${goals.waterGoalGal} gal)`}
          pct={waterPct}
        />
        <GoalCard
          label="Workouts this week"
          actual={`${workoutsThisWeek}`}
          target={`${goals.workoutsPerWeekGoal}`}
          pct={workoutsPct}
        />
      </div>

      <div className="goals-view__macros">
        <h3>Other macros today</h3>
        <div className="goals-view__macros-row">
          <span>{round1(carbsToday)}g carbs</span>
          <span>{round1(fatToday)}g fat</span>
        </div>
      </div>
    </div>
  );
}
