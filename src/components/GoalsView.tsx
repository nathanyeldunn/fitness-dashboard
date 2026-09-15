import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { getGoalSettings, updateGoalSettings } from "../lib/db/goals";
import { computeDailyTotals, getLogEntriesForDate } from "../lib/db/nutrition";
import { getWaterEntry } from "../lib/db/water";
import { getRollingAverage } from "../lib/db/bodyWeight";
import { getCompletedTrainingDaysInRange } from "../lib/db/calendar";
import { addDaysISO, calculateAge, todayISO, weekdayOfISO } from "../lib/dateUtils";
import { ACTIVITY_LEVELS, calculateBMR, calculateTDEE, type Sex } from "../lib/tdee";
import type { GoalSettingsRecord } from "../lib/db/schema";
import { IconGear } from "./icons";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface GoalCardProps {
  label: string;
  actual: string;
  target: string;
  pct: number;
  action?: ReactNode;
  footer?: ReactNode;
}

function GoalCard({ label, actual, target, pct, action, footer }: GoalCardProps) {
  const met = pct >= 100;
  return (
    <div className="goal-card">
      {action}
      <div className="goal-card__label">{label}</div>
      <div className={`goal-card__actual ${met ? "goal-card__actual--met" : ""}`}>{actual}</div>
      <div className="muted">of {target}</div>
      <div className="goal-card__bar">
        <div className="goal-card__bar-fill" style={{ width: `${pct}%` }} />
      </div>
      {footer}
    </div>
  );
}

interface GoalsViewProps {
  onOpenSettings: () => void;
}

export function GoalsView({ onOpenSettings }: GoalsViewProps) {
  const [goals, setGoals] = useState<GoalSettingsRecord | null>(null);
  const [editing, setEditing] = useState(false);
  const [proteinInput, setProteinInput] = useState("");
  const [waterInput, setWaterInput] = useState("");
  const [workoutsInput, setWorkoutsInput] = useState("");

  const [tdeeEditing, setTdeeEditing] = useState(false);
  const [dobInput, setDobInput] = useState("");
  const [sexInput, setSexInput] = useState<Sex | "">("");
  const [heightInput, setHeightInput] = useState("");
  const [activityInput, setActivityInput] = useState("");

  const [proteinToday, setProteinToday] = useState(0);
  const [carbsToday, setCarbsToday] = useState(0);
  const [fatToday, setFatToday] = useState(0);
  const [caloriesToday, setCaloriesToday] = useState(0);
  const [waterOzToday, setWaterOzToday] = useState(0);
  const [workoutsThisWeek, setWorkoutsThisWeek] = useState(0);
  const [rollingWeightLbs, setRollingWeightLbs] = useState<number | null>(null);

  async function refresh() {
    const today = todayISO();
    const weekStart = addDaysISO(today, -weekdayOfISO(today));
    const weekEnd = addDaysISO(weekStart, 6);

    const [g, entries, water, workoutCount, rollingWeight] = await Promise.all([
      getGoalSettings(),
      getLogEntriesForDate(today),
      getWaterEntry(today),
      getCompletedTrainingDaysInRange(weekStart, weekEnd),
      getRollingAverage(today, 7),
    ]);

    setGoals(g);
    setProteinInput(String(g.proteinGoalG));
    setWaterInput(String(g.waterGoalGal));
    setWorkoutsInput(String(g.workoutsPerWeekGoal));
    setDobInput(g.tdeeDateOfBirth ?? "");
    setSexInput(g.tdeeSex ?? "");
    setHeightInput(g.tdeeHeightIn != null ? String(g.tdeeHeightIn) : "");
    setActivityInput(g.tdeeActivityMultiplier != null ? String(g.tdeeActivityMultiplier) : "");

    const totals = computeDailyTotals(entries);
    setProteinToday(totals.protein);
    setCarbsToday(totals.carbs);
    setFatToday(totals.fat);
    setCaloriesToday(totals.calories);
    setWaterOzToday(water?.ounces ?? 0);
    setWorkoutsThisWeek(workoutCount);
    setRollingWeightLbs(rollingWeight?.averageLbs ?? null);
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

  async function handleSaveTdee() {
    const height = parseFloat(heightInput);
    const activity = parseFloat(activityInput);
    if (!dobInput) return;
    if (sexInput !== "male" && sexInput !== "female") return;
    if (!Number.isFinite(height) || height <= 0) return;
    if (!Number.isFinite(activity) || activity <= 0) return;
    await updateGoalSettings({
      tdeeDateOfBirth: dobInput,
      tdeeSex: sexInput,
      tdeeHeightIn: height,
      tdeeActivityMultiplier: activity,
    });
    setTdeeEditing(false);
    await refresh();
  }

  if (!goals) return <p className="muted">Loading...</p>;

  const waterGoalOz = goals.waterGoalGal * 128;
  const proteinPct = goals.proteinGoalG > 0 ? Math.min(100, Math.round((proteinToday / goals.proteinGoalG) * 100)) : 0;
  const waterPct = waterGoalOz > 0 ? Math.min(100, Math.round((waterOzToday / waterGoalOz) * 100)) : 0;
  const workoutsPct =
    goals.workoutsPerWeekGoal > 0 ? Math.min(100, Math.round((workoutsThisWeek / goals.workoutsPerWeekGoal) * 100)) : 0;

  const tdeeReady =
    goals.tdeeDateOfBirth != null &&
    goals.tdeeSex != null &&
    goals.tdeeHeightIn != null &&
    goals.tdeeActivityMultiplier != null;
  const maintenanceCalories =
    tdeeReady && rollingWeightLbs != null
      ? calculateTDEE(
          calculateBMR(rollingWeightLbs, goals.tdeeHeightIn!, calculateAge(goals.tdeeDateOfBirth!, todayISO()), goals.tdeeSex!),
          goals.tdeeActivityMultiplier!,
        )
      : null;
  const caloriesTarget = maintenanceCalories != null ? `${maintenanceCalories} kcal` : !tdeeReady ? "set up TDEE" : "log bodyweight";
  const caloriesPct = maintenanceCalories ? Math.min(100, Math.round((caloriesToday / maintenanceCalories) * 100)) : 0;

  return (
    <div className="goals-view">
      <div className="goals-view__header">
        <h2>Goals</h2>
        <div className="goals-view__header-actions">
          <button
            type="button"
            className="btn-toggle"
            aria-pressed={editing}
            onClick={() => setEditing((v) => !v)}
          >
            Edit targets
          </button>
          <button
            type="button"
            className="goals-view__settings-btn"
            aria-label="Settings"
            onClick={onOpenSettings}
          >
            <IconGear width={22} height={22} />
          </button>
        </div>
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
        <GoalCard
          label="Protein today"
          actual={`${round1(proteinToday)}g`}
          target={`${goals.proteinGoalG}g`}
          pct={proteinPct}
          footer={
            <div className="goal-card__footnote">
              <span>{round1(carbsToday)}g carbs</span>
              <span>{round1(fatToday)}g fat</span>
            </div>
          }
        />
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
        <GoalCard
          label="Calories today"
          actual={`${round1(caloriesToday)}`}
          target={caloriesTarget}
          pct={caloriesPct}
          action={
            <button
              type="button"
              className="goal-card__action-btn"
              aria-label="TDEE calculator settings"
              onClick={() => setTdeeEditing((v) => !v)}
            >
              ⚙
            </button>
          }
        />
      </div>

      {tdeeEditing && (
        <div className="goals-view__edit">
          <label>
            Date of birth
            <input type="date" value={dobInput} onChange={(e) => setDobInput(e.target.value)} />
          </label>
          <label>
            Sex
            <select value={sexInput} onChange={(e) => setSexInput(e.target.value as Sex)}>
              <option value="" disabled>
                Select...
              </option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>
          <label>
            Height (in)
            <input type="number" min="0" step="0.5" value={heightInput} onChange={(e) => setHeightInput(e.target.value)} />
          </label>
          <label>
            Activity level
            <select value={activityInput} onChange={(e) => setActivityInput(e.target.value)}>
              <option value="" disabled>
                Select...
              </option>
              {ACTIVITY_LEVELS.map((level) => (
                <option key={level.value} value={level.value}>
                  {level.label}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">Weight is pulled from your 7-day rolling bodyweight average automatically.</p>
          <button type="button" className="primary" onClick={() => void handleSaveTdee()}>
            Save TDEE inputs
          </button>
        </div>
      )}
    </div>
  );
}
