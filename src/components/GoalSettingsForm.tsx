import { useEffect, useState } from "react";
import type { GoalSettingsRecord } from "../lib/db/schema";
import { getGoalSettings, updateGoalSettings } from "../lib/db/goals";

/** Daily/weekly target editing — relocated here from GoalsView, since progress against these now lives in the day-detail panel's NutritionSummary instead of a dedicated Goals tab. */
export function GoalSettingsForm() {
  const [goals, setGoals] = useState<GoalSettingsRecord | null>(null);
  const [proteinInput, setProteinInput] = useState("");
  const [carbsInput, setCarbsInput] = useState("");
  const [fatInput, setFatInput] = useState("");
  const [waterInput, setWaterInput] = useState("");
  const [workoutsInput, setWorkoutsInput] = useState("");
  const [justSaved, setJustSaved] = useState(false);

  async function refresh() {
    const g = await getGoalSettings();
    setGoals(g);
    setProteinInput(String(g.proteinGoalG));
    setCarbsInput(String(g.carbsGoalG));
    setFatInput(String(g.fatGoalG));
    setWaterInput(String(g.waterGoalGal));
    setWorkoutsInput(String(g.workoutsPerWeekGoal));
  }

  useEffect(() => {
    void refresh();
  }, []);

  const parsed = {
    protein: parseFloat(proteinInput),
    carbs: parseFloat(carbsInput),
    fat: parseFloat(fatInput),
    water: parseFloat(waterInput),
    workouts: parseFloat(workoutsInput),
  };
  const valid = Object.values(parsed).every((n) => Number.isFinite(n) && n > 0);

  async function handleSave() {
    if (!valid) return;
    await updateGoalSettings({
      proteinGoalG: parsed.protein,
      carbsGoalG: parsed.carbs,
      fatGoalG: parsed.fat,
      waterGoalGal: parsed.water,
      workoutsPerWeekGoal: parsed.workouts,
    });
    setJustSaved(true);
    setTimeout(() => setJustSaved(false), 1500);
  }

  if (!goals) return <p className="muted">Loading...</p>;

  return (
    <div className="goals-view__edit">
      <label>
        Protein goal (g/day)
        <input type="number" inputMode="numeric" min="0" step="1" value={proteinInput} onChange={(e) => setProteinInput(e.target.value)} />
      </label>
      <label>
        Carbs goal (g/day)
        <input type="number" inputMode="numeric" min="0" step="1" value={carbsInput} onChange={(e) => setCarbsInput(e.target.value)} />
      </label>
      <label>
        Fat goal (g/day)
        <input type="number" inputMode="numeric" min="0" step="1" value={fatInput} onChange={(e) => setFatInput(e.target.value)} />
      </label>
      <label>
        Water goal (gal/day)
        <input type="number" inputMode="decimal" min="0" step="0.25" value={waterInput} onChange={(e) => setWaterInput(e.target.value)} />
      </label>
      <label>
        Workouts goal (per week)
        <input type="number" inputMode="numeric" min="0" step="1" value={workoutsInput} onChange={(e) => setWorkoutsInput(e.target.value)} />
      </label>
      <button type="button" className="primary" onClick={() => void handleSave()} disabled={!valid}>
        {justSaved ? "Saved" : "Save targets"}
      </button>
    </div>
  );
}
