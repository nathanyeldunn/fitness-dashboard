import type { WidgetDefinition } from "./types";
import { devSampleWidget } from "./devSample";
import { bodyweightWidget } from "./BodyweightWidget";
import { clubWidget } from "./ClubWidget";
import { todayWorkoutWidget } from "./TodayWorkoutWidget";
import { weeklyTrainingWidget } from "./WeeklyTrainingWidget";
import { oneRepMaxWidget } from "./OneRepMaxWidget";
import { bodyMapWidget } from "./BodyMapWidget";
import { strengthScoreWidget } from "./StrengthScoreWidget";
import { weeklyVolumeWidget } from "./WeeklyVolumeWidget";
import { micronutrientsWidget } from "./MicronutrientsWidget";
import { streakWidget } from "./StreakWidget";
import { trendOverlayWidget } from "./TrendOverlayWidget";
import { recoveryWidget, sleepWidget } from "./StatusWidgets";

/**
 * The widget registry. Real widgets get added here one at a time. Ships empty
 * (blank-slate principle); the layout-test tile below exists in dev builds only.
 */
const definitions: WidgetDefinition[] = [sleepWidget, recoveryWidget, todayWorkoutWidget, bodyweightWidget, clubWidget, weeklyTrainingWidget, oneRepMaxWidget, bodyMapWidget, strengthScoreWidget, weeklyVolumeWidget, micronutrientsWidget, streakWidget, trendOverlayWidget, ...(import.meta.env.DEV ? [devSampleWidget] : [])];

export function getWidgetDefinitions(): WidgetDefinition[] {
  return definitions;
}

export function getWidgetDefinition(id: string): WidgetDefinition | undefined {
  return definitions.find((d) => d.id === id);
}
