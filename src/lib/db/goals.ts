import { db } from "./database";
import type { GoalSettingsRecord } from "./schema";

const GOAL_SETTINGS_ID = "singleton";

const DEFAULT_GOALS: Omit<GoalSettingsRecord, "id"> = {
  proteinGoalG: 175,
  waterGoalGal: 1,
  workoutsPerWeekGoal: 5,
};

export async function getGoalSettings(): Promise<GoalSettingsRecord> {
  const existing = await db.goalSettings.get(GOAL_SETTINGS_ID);
  return existing ?? { id: GOAL_SETTINGS_ID, ...DEFAULT_GOALS };
}

export async function updateGoalSettings(fields: Omit<GoalSettingsRecord, "id">): Promise<void> {
  await db.goalSettings.put({ id: GOAL_SETTINGS_ID, ...fields });
}
