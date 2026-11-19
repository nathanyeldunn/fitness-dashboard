import { addDaysISO } from "./dateUtils";

export interface WeightPoint {
  date: string;
  lbs: number;
}

export interface TrendPoint {
  date: string;
  /** The logged weight that day. */
  raw: number;
  /** Trailing 7-day average as of that day (only logged days count, same rule as getRollingAverage). */
  avg: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Average of logged entries within the `windowDays` ending on `asOf`; null when none. */
export function trailingAverage(entries: WeightPoint[], asOf: string, windowDays = 7): number | null {
  const start = addDaysISO(asOf, -(windowDays - 1));
  const inWindow = entries.filter((e) => e.date >= start && e.date <= asOf);
  if (inWindow.length === 0) return null;
  return round1(inWindow.reduce((t, e) => t + e.lbs, 0) / inWindow.length);
}

/** One point per logged day in the `days` ending on `endISO`, oldest first, each carrying its 7-day average. */
export function buildTrend(entries: WeightPoint[], endISO: string, days: number): TrendPoint[] {
  const start = addDaysISO(endISO, -(days - 1));
  return entries
    .filter((e) => e.date >= start && e.date <= endISO)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ date: e.date, raw: e.lbs, avg: trailingAverage(entries, e.date, 7) ?? e.lbs }));
}

/** Change in the 7-day average versus a week earlier (negative = down); null unless both windows have data. */
export function weeklyChange(entries: WeightPoint[], asOf: string): number | null {
  const now = trailingAverage(entries, asOf, 7);
  const before = trailingAverage(entries, addDaysISO(asOf, -7), 7);
  if (now == null || before == null) return null;
  return round1(now - before);
}

/** Change in the 7-day average across the trend's span (first point to last); null with fewer than two points. */
export function spanChange(trend: TrendPoint[]): number | null {
  if (trend.length < 2) return null;
  return round1(trend[trend.length - 1].avg - trend[0].avg);
}
