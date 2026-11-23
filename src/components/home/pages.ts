import { newInstance } from "./types";
import { getWidgetDefinition } from "./registry";
import type { HomeWidgetInstance } from "../../lib/db/schema";

export type HomePageId = "status" | "training" | "nutrition" | "strength" | "body";

export const HOME_PAGES: { id: HomePageId; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "training", label: "Training" },
  { id: "nutrition", label: "Nutrition" },
  { id: "strength", label: "Strength" },
  { id: "body", label: "Body" },
];

/** Starting widgets per page. Layout only, no personal data; the user can add, remove, resize and reorder from here. */
const STARTING_WIDGETS: Record<HomePageId, { type: string; size?: "small" | "medium" | "large" }[]> = {
  status: [{ type: "daily-status" }, { type: "next-action" }, { type: "today-workout" }, { type: "protein" }, { type: "sleep" }, { type: "strength-score" }],
  training: [{ type: "today-workout" }, { type: "calendar" }, { type: "weekly-training" }, { type: "weekly-volume" }, { type: "streak" }],
  nutrition: [{ type: "protein" }, { type: "food-log" }, { type: "water" }, { type: "supplements" }, { type: "micronutrients" }],
  strength: [{ type: "one-rep-max" }, { type: "club" }, { type: "strength-score" }, { type: "body-map" }, { type: "streak" }],
  body: [{ type: "bodyweight" }, { type: "sleep" }, { type: "recovery" }, { type: "trend-overlay" }],
};

export function startingWidgets(page: HomePageId): HomeWidgetInstance[] {
  return STARTING_WIDGETS[page].flatMap(({ type, size }) => {
    const def = getWidgetDefinition(type);
    return def ? [{ ...newInstance(def), ...(size ? { size } : {}) }] : [];
  });
}
