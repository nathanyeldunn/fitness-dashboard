import { useEffect, useState } from "react";
import { getGoalSettings, updateGoalSettings } from "../lib/db/goals";
import { ACTIVITY_LEVELS, type Sex } from "../lib/tdee";

/**
 * TDEE calculator inputs (date of birth, sex, height, activity level) —
 * relocated here from a gear icon on the Goals "Calories today" card
 * (ROLLOUT-PLAN.md Phase 7). The Calories card itself, and the maintenance
 * calorie math it displays, stay on Goals unchanged — only this setup form
 * moved, same pattern as the Phase 5 supplement-list relocation.
 */
export function TdeeSettings() {
  const [dobInput, setDobInput] = useState("");
  const [sexInput, setSexInput] = useState<Sex | "">("");
  const [heightInput, setHeightInput] = useState("");
  const [activityInput, setActivityInput] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void getGoalSettings().then((g) => {
      setDobInput(g.tdeeDateOfBirth ?? "");
      setSexInput(g.tdeeSex ?? "");
      setHeightInput(g.tdeeHeightIn != null ? String(g.tdeeHeightIn) : "");
      setActivityInput(g.tdeeActivityMultiplier != null ? String(g.tdeeActivityMultiplier) : "");
    });
  }, []);

  async function handleSave() {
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
    setSaved(true);
  }

  return (
    <div className="goals-view__edit">
      <p className="muted">Your calorie target is your estimated maintenance (Mifflin-St Jeor, from your 7-day average weight), adjusted for your goal mode.</p>
      <label>
        Date of birth
        <input
          type="date"
          value={dobInput}
          onChange={(e) => {
            setDobInput(e.target.value);
            setSaved(false);
          }}
        />
      </label>
      <label>
        Sex
        <select
          value={sexInput}
          onChange={(e) => {
            setSexInput(e.target.value as Sex);
            setSaved(false);
          }}
        >
          <option value="" disabled>
            Select...
          </option>
          <option value="male">Male</option>
          <option value="female">Female</option>
        </select>
      </label>
      <label>
        Height (in)
        <input
          type="number"
          inputMode="decimal"
          min="0"
          step="0.5"
          value={heightInput}
          onChange={(e) => {
            setHeightInput(e.target.value);
            setSaved(false);
          }}
        />
      </label>
      <label>
        Activity level
        <select
          value={activityInput}
          onChange={(e) => {
            setActivityInput(e.target.value);
            setSaved(false);
          }}
        >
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
      <button type="button" className="primary" onClick={() => void handleSave()}>
        {saved ? "Saved" : "Save TDEE inputs"}
      </button>
    </div>
  );
}
