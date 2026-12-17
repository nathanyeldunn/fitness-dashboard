import { addDaysISO, todayISO, weekdayOfISO } from "../dateUtils";
import { judgeDay, lockedInStreak, type Item, type LockedStreak } from "../lockedInStreak";
import { getCalendarWeeks } from "./calendarCells";
import { getCalorieTarget } from "./calorieTarget";
import { db } from "./database";
import { getGoalSettings } from "./goals";
import { computeDailyTotals, getAllFoodLogEntries } from "./nutrition";
import { getSupplements } from "./supplements";

/** Days that met a minute goal per kind, and the rest of what each day is judged on, against today's goals. */
export async function getLockedInStreak(today: string = todayISO()): Promise<LockedStreak> {
  const [goals, target, food, water, sleep, supplements, taken, recovery, weights, workouts] = await Promise.all([
    getGoalSettings(),
    getCalorieTarget(today),
    getAllFoodLogEntries(),
    db.waterLogEntries.toArray(),
    db.sleepEntries.toArray(),
    getSupplements(),
    db.supplementLogEntries.toArray(),
    db.recoveryEntries.toArray(),
    db.bodyWeightEntries.toArray(),
    Promise.all([db.calendarDays.toArray(), db.customWorkouts.toArray()]),
  ]);

  const foodByDate = new Map<string, typeof food>();
  for (const e of food) foodByDate.set(e.loggedDate, [...(foodByDate.get(e.loggedDate) ?? []), e]);
  const totals = new Map([...foodByDate].map(([date, entries]) => [date, computeDailyTotals(entries)]));
  const ounces = new Map(water.map((w) => [w.loggedDate, w.ounces]));
  const slept = new Map(sleep.map((s) => [s.wakeDate, s.durationMin]));
  // Any supplement counts: running out of one should not cost the day.
  const tookAny = new Set(taken.map((t) => t.loggedDate));
  const [calendarDays, customs] = workouts;
  const dates = [
    ...food.map((e) => e.loggedDate),
    ...water.map((e) => e.loggedDate),
    ...slept.keys(),
    ...taken.map((e) => e.loggedDate),
    ...calendarDays.filter((c) => c.status === "completed").map((c) => c.scheduledDate),
    ...customs.filter((c) => c.status === "completed").map((c) => c.date),
  ].filter((d) => d <= today);
  const first = dates.length === 0 ? null : dates.reduce((a, b) => (a < b ? a : b));
  if (first === null) return lockedInStreak(null, today, () => ({ failed: [], passed: true }), () => []);

  const gridStart = addDaysISO(first, -weekdayOfISO(first));
  const gridEnd = addDaysISO(today, 6 - weekdayOfISO(today));
  const grid: string[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDaysISO(d, 1)) grid.push(d);
  const { cells } = await getCalendarWeeks(grid);

  const judge = (date: string) => {
    const t = totals.get(date);
    const tracked: Item[] = ["Training"];
    const failed: Item[] = [];
    // A planned rest or spare day is not marked missed, so it earns the training share.
    const check = (item: Item, on: boolean, met: boolean) => {
      if (!on) return;
      tracked.push(item);
      if (!met) failed.push(item);
    };
    if (cells.get(date)?.mark === "missed") failed.push("Training");
    check("Protein", food.length > 0 && goals.proteinGoalG > 0, (t?.protein ?? 0) >= goals.proteinGoalG);
    check("Water", water.length > 0, (ounces.get(date) ?? 0) >= goals.waterGoalGal * 128);
    check("Sleep", sleep.length > 0, (slept.get(date) ?? 0) >= goals.sleepTargetMinH * 60);
    check("Calories", food.length > 0 && target.target !== null, !!t && Math.abs(t.calories - target.target!) <= target.target! * 0.1);
    check("Supplements", supplements.length > 0 && taken.length > 0, tookAny.has(date));
    return judgeDay(tracked, failed);
  };

  const weeklyFailed = (start: string) => {
    const end = addDaysISO(start, 6);
    const inWeek = (d: string) => d >= start && d <= end;
    const failed: string[] = [];
    for (const [kind, label, minutes, days] of [
      ["cardio", "Cardio days", goals.cardioMinutesGoal, goals.cardioDaysGoal],
      ["sauna", "Sauna days", goals.saunaMinutesGoal, goals.saunaDaysGoal],
    ] as const) {
      const mine = recovery.filter((r) => r.kind === kind);
      if (mine.length > 0 && mine.filter((r) => inWeek(r.loggedDate) && r.minutes >= minutes).length < days) failed.push(label);
    }
    if (weights.length > 0 && weights.filter((w) => inWeek(w.loggedDate)).length < 3) failed.push("Weigh-ins");
    return failed;
  };

  return lockedInStreak(first, today, judge, weeklyFailed);
}
