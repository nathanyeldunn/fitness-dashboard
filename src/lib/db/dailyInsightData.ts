import { addDaysISO, weekdayOfISO } from "../dateUtils";
import { dailyInsights, type DailyInsight } from "../dailyInsights";
import { laggingGroup } from "../insights";
import type { Item, LockedStreak } from "../lockedInStreak";
import { MUSCLE_GROUPS } from "../muscles";
import { findPersonalRecords } from "../streaks";
import { getCalendarWeeks } from "./calendarCells";
import { db } from "./database";
import { getExerciseHistoryIndex } from "./exerciseHistoryIndex";
import { getWeeklyVolume } from "./weeklyVolume";

export async function getDailyInsights(today: string, streak: LockedStreak): Promise<DailyInsight[]> {
  const weekStart = addDaysISO(today, -weekdayOfISO(today));
  const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(weekStart, i));
  const [food, water, sleep, weights, calendar, history, volume] = await Promise.all([
    db.foodLogEntries.count(),
    db.waterLogEntries.count(),
    db.sleepEntries.count(),
    db.bodyWeightEntries.toArray(),
    getCalendarWeeks(dates),
    getExerciseHistoryIndex(),
    getWeeklyVolume(today),
  ]);
  const logged = new Set<Item>();
  if (food > 0) logged.add("Protein");
  if (water > 0) logged.add("Water");
  if (sleep > 0) logged.add("Sleep");
  const record = findPersonalRecords(history).find((r) => r.date >= addDaysISO(today, -2) && r.date <= today);
  const group = laggingGroup(volume.map((w) => w.groups));
  return dailyInsights({
    today,
    weekStart,
    streak,
    logged,
    record: record ?? null,
    week: calendar.weeks.get(weekStart) ?? null,
    laggingGroup: group === null ? null : MUSCLE_GROUPS[group].label.toLowerCase(),
    weighInsThisWeek: weights.length === 0 ? null : weights.filter((w) => w.loggedDate >= weekStart && w.loggedDate <= today).length,
  });
}
