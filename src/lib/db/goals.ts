import { db } from "./database";
import type { GoalSettingsRecord } from "./schema";

const GOAL_SETTINGS_ID = "singleton";

const DEFAULT_GOALS: Omit<GoalSettingsRecord, "id"> = {
  proteinGoalG: 175,
  carbsGoalG: 200,
  fatGoalG: 70,
  waterGoalGal: 1,
  workoutsPerWeekGoal: 5,
  tdeeDateOfBirth: null,
  tdeeSex: null,
  tdeeHeightIn: null,
  tdeeActivityMultiplier: null,
  smoker: false,
  sleepTargetMinH: 7.5,
  sleepTargetMaxH: 9,
  cardioMinutesGoal: 10,
  cardioDaysGoal: 5,
  saunaMinutesGoal: 20,
  saunaDaysGoal: 5,
};

/** Defaults are spread first so a record saved before a given field existed still returns a usable value for it. */
export async function getGoalSettings(): Promise<GoalSettingsRecord> {
  const existing = await db.goalSettings.get(GOAL_SETTINGS_ID);
  return { id: GOAL_SETTINGS_ID, ...DEFAULT_GOALS, ...existing };
}

export async function updateGoalSettings(patch: Partial<Omit<GoalSettingsRecord, "id">>): Promise<void> {
  const current = await getGoalSettings();
  await db.goalSettings.put({ ...current, ...patch, id: GOAL_SETTINGS_ID });
}
