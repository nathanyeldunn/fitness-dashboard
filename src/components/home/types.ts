import type { ReactNode } from "react";
import type { HomeWidgetInstance, HomeWidgetSettingValue, HomeWidgetSize } from "../../lib/db/schema";

/** Where tapping a widget (or a shortcut inside one) can send the user. */
export type HomeRoute = "home" | "workouts" | "trends" | "settings" | "log-workout" | "log-food" | "expand-today-workout" | "expand-calendar" | "expand-protein" | "expand-water" | "expand-weekly-training" | "expand-supplements" | "expand-micronutrients" | "expand-bodyweight" | "expand-club" | "expand-one-rep-max" | "expand-strength-score" | "expand-body-map" | "expand-weekly-volume" | "expand-streak" | "expand-trends" | "expand-recovery" | "expand-daily-status";

export interface SettingOption {
  value: string;
  label: string;
}

/**
 * Per-instance setting. A select by default; with `multi` the sheet shows
 * checkboxes and the value is stored as a comma-separated string of option
 * values (read it with `parseMulti`).
 */
export interface SettingField {
  key: string;
  label: string;
  options: SettingOption[];
  default: string;
  multi?: boolean;
}

export function parseMulti(value: string | number | boolean | undefined, fallback: string): string[] {
  const raw = typeof value === "string" ? value : fallback;
  return raw.split(",").filter(Boolean);
}

export interface WidgetPage {
  id: string;
  label: string;
}

export interface WidgetRenderProps {
  size: HomeWidgetSize;
  settings: Record<string, HomeWidgetSettingValue>;
  /** Current page id when the instance is paged; null otherwise. */
  page: string | null;
  navigate: (route: HomeRoute) => void;
  /** Opens a plan day in the full-screen workout log. */
  openPlanDay: (dayId: string) => void;
}

export type WidgetCategory = "Status" | "Training" | "Nutrition" | "Body" | "Strength" | "Trends" | "Dev";

/** One entry per widget type. Adding a widget = one entry here plus its component. */
export interface WidgetDefinition {
  id: string;
  title: string;
  description: string;
  sizes: HomeWidgetSize[];
  defaultSize: HomeWidgetSize;
  settings?: SettingField[];
  /** Views that can be swiped through when the instance is "paged". */
  pages?: WidgetPage[];
  /** Sizes where paging applies (default: all sizes). */
  pagedSizes?: HomeWidgetSize[];
  /** New instances start paged (all pages included). */
  defaultPaged?: boolean;
  /** Group in the widget directory. */
  category: WidgetCategory;
  /** Where tapping the widget body goes. */
  route: HomeRoute;
  /** When set, a tap asks this for the destination instead of using `route` (e.g. the next-action card). */
  resolveRoute?: () => Promise<HomeRoute>;
  render: (props: WidgetRenderProps) => ReactNode;
}

export function defaultSettings(def: WidgetDefinition): Record<string, HomeWidgetSettingValue> {
  const out: Record<string, HomeWidgetSettingValue> = {};
  for (const f of def.settings ?? []) out[f.key] = f.default;
  return out;
}

export function newInstance(def: WidgetDefinition): HomeWidgetInstance {
  return {
    id: crypto.randomUUID(),
    type: def.id,
    size: def.defaultSize,
    settings: defaultSettings(def),
    paged: !!def.defaultPaged && (def.pages?.length ?? 0) > 1,
    pages: (def.pages ?? []).map((p) => p.id),
  };
}
