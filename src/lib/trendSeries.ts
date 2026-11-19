import { addDaysISO } from "./dateUtils";
import { computeDailyTotals } from "./db/nutrition";
import type { BodyWeightEntryRecord, FoodLogEntryRecord } from "./db/schema";

/** Same shape as the Trends chart's point; kept here so lib code doesn't import from components. */
export interface SeriesPoint {
  date: string;
  value: number;
}

export function computeRollingAverageSeries(entries: BodyWeightEntryRecord[]): SeriesPoint[] {
  const sorted = [...entries].sort((a, b) => a.loggedDate.localeCompare(b.loggedDate));
  return sorted.map((e) => {
    const windowStart = addDaysISO(e.loggedDate, -6);
    const windowEntries = sorted.filter((x) => x.loggedDate >= windowStart && x.loggedDate <= e.loggedDate);
    const avg = windowEntries.reduce((sum, x) => sum + x.weightLbs, 0) / windowEntries.length;
    return { date: e.loggedDate, value: Math.round(avg * 10) / 10 };
  });
}

export function groupFoodEntriesByDay(entries: FoodLogEntryRecord[]): Map<string, FoodLogEntryRecord[]> {
  const byDate = new Map<string, FoodLogEntryRecord[]>();
  for (const e of entries) {
    const list = byDate.get(e.loggedDate) ?? [];
    list.push(e);
    byDate.set(e.loggedDate, list);
  }
  return byDate;
}

export function groupProteinByDay(entries: FoodLogEntryRecord[]): SeriesPoint[] {
  return Array.from(groupFoodEntriesByDay(entries).entries())
    .map(([date, list]) => ({ date, value: Math.round(computeDailyTotals(list).protein * 10) / 10 }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function groupCaloriesByDay(entries: FoodLogEntryRecord[]): SeriesPoint[] {
  return Array.from(groupFoodEntriesByDay(entries).entries())
    .map(([date, list]) => ({ date, value: Math.round(computeDailyTotals(list).calories) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Percent change from each series' own first logged value — used whenever the selected metrics span more than one unit, so everything shares a single axis instead of a banned dual-axis. */
export function indexToPercentChange(points: SeriesPoint[]): SeriesPoint[] {
  if (points.length === 0) return points;
  const baseline = points[0].value;
  if (baseline === 0) return points.map((p) => ({ ...p, value: 0 }));
  return points.map((p) => ({ date: p.date, value: Math.round(((p.value - baseline) / baseline) * 1000) / 10 }));
}

/** Points from the last `days` days up to and including `endISO`. */
export function lastDays(points: SeriesPoint[], endISO: string, days: number): SeriesPoint[] {
  const start = addDaysISO(endISO, -(days - 1));
  return points.filter((p) => p.date >= start && p.date <= endISO);
}
