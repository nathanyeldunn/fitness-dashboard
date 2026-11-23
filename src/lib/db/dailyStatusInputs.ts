/** Gatherers for the Daily Status calculator. Phase 3 covers the body-progress side; Phase 4 adds getDailyStatusInputs(date) on top of these. */
import { bodyProgress } from "../dailyStatus/body";
import type { BodyInput, DailyStatusInputs } from "../dailyStatus/types";
import { dotsScore } from "../strength";
import { addDaysISO, todayISO } from "../dateUtils";
import { db } from "./database";
import { getBodyGoalHistory, modeAsOf } from "./bodyGoal";
import { getBodyWeightEntriesInRange, getRollingAverage } from "./bodyWeight";
import { deficitPercent } from "../calorieTarget";
import { getCalorieTarget, getIntakeStats } from "./calorieTarget";
import { getGoalSettings } from "./goals";
import { computeDailyTotals, getLogEntriesForDate, getLogEntriesInRange } from "./nutrition";
import { getRecoveryEntriesInRange, hasEverLogged } from "./recovery";
import type { RecoveryKind } from "./schema";
import { getSleepEntry } from "./sleep";
import { getBigThreeTotalsAt } from "./strengthData";
import { getWeeklyVolume } from "./weeklyVolume";
import { getWeekOverview } from "./weekTraining";

/** Fewer logged days than this and a protein adherence average is not trusted (gate skipped). */
const MIN_PROTEIN_DAYS = 3;

/** 7-day average bodyweight as of a date, or null under 3 weigh-ins in the window. */
export async function usableAverage(date: string): Promise<number | null> {
  const r = await getRollingAverage(date, 7);
  return r && r.daysCounted >= 3 ? r.averageLbs : null;
}

/** Mean of protein / goal over the 7 days ending on `date`, counting only days with food logged. */
export async function getProteinAdherence(date: string, proteinGoalG: number): Promise<number | null> {
  if (proteinGoalG <= 0) return null;
  const entries = await getLogEntriesInRange(addDaysISO(date, -6), date);
  const byDay = new Map<string, number>();
  for (const e of entries) byDay.set(e.loggedDate, (byDay.get(e.loggedDate) ?? 0) + e.proteinPerServing * e.servings);
  if (byDay.size < MIN_PROTEIN_DAYS) return null;
  const ratios = [...byDay.values()].map((g) => g / proteinGoalG);
  return ratios.reduce((a, b) => a + b, 0) / ratios.length;
}

/** Completed sessions per week averaged over the 14 days ending on `date`. */
export async function getSessionsPerWeek(date: string): Promise<number> {
  const [prior, last] = await Promise.all([getWeekOverview(addDaysISO(date, -13)), getWeekOverview(addDaysISO(date, -6))]);
  return [...prior, ...last].filter((d) => d.state === "done").length / 2;
}

/**
 * Everything bodyProgress() needs for a date. `totals` = Big 3 totals [as of date, 30 days earlier] if the caller already has them.
 */
export async function getBodyInput(date: string, totals?: (number | null)[]): Promise<BodyInput> {
  const goals = await getGoalSettings();
  const [history, avgNow, avgWeekAgo, avg28, avg14, proteinAdherence, sessionsPerWeek, target, stats] = await Promise.all([
    getBodyGoalHistory(),
    usableAverage(date),
    usableAverage(addDaysISO(date, -7)),
    usableAverage(addDaysISO(date, -28)),
    usableAverage(addDaysISO(date, -14)),
    getProteinAdherence(date, goals.proteinGoalG),
    getSessionsPerWeek(date),
    getCalorieTarget(date, goals),
    getIntakeStats(date),
  ]);
  const windowDays = avg28 !== null ? 28 : 14;
  let strengthPct: number | null = null;
  const [now, then] = totals ?? (await getBigThreeTotalsAt([date, addDaysISO(date, -30)]));
  if (now !== null && then !== null && then > 0) strengthPct = ((now - then) / then) * 100;
  return {
    mode: modeAsOf(history, date)?.mode ?? null,
    avgNow,
    avgWeekAgo,
    avgWindowAgo: avg28 ?? avg14,
    windowDays,
    strengthPct,
    proteinAdherence,
    sessionsPerWeek,
    deficitPct: deficitPercent(target.maintenance, stats),
  };
}

const hourDecimalNow = () => {
  const n = new Date();
  return n.getHours() + n.getMinutes() / 60;
};

async function anyWorkoutEver(): Promise<boolean> {
  const [cal, custom] = await Promise.all([db.calendarDays.where("status").equals("completed").count(), db.customWorkouts.where("status").equals("completed").count()]);
  return cal + custom > 0;
}

/** Everything the pure calculator needs for one date, as plain numbers. The calculator never touches the database. */
export async function getDailyStatusInputs(date: string): Promise<DailyStatusInputs> {
  const from7 = addDaysISO(date, -6);
  const from30 = addDaysISO(date, -30);
  const [goals, sleepRow, dayFood, weekFood, anyFood, weekWeights, totals, volume, ever, weeks, rec, cardioEver, saunaEver] = await Promise.all([
    getGoalSettings(),
    getSleepEntry(date),
    getLogEntriesForDate(date),
    getLogEntriesInRange(from7, date),
    db.foodLogEntries.count(),
    getBodyWeightEntriesInRange(from7, date),
    getBigThreeTotalsAt([date, from30]),
    getWeeklyVolume(date),
    anyWorkoutEver(),
    getWeekOverview(from7),
    getRecoveryEntriesInRange(from7, date),
    hasEverLogged("cardio"),
    hasEverLogged("sauna"),
  ]);
  const [avgNow, avg30, body] = await Promise.all([usableAverage(date), usableAverage(from30), getBodyInput(date, totals)]);

  const minutesByDay = (kind: RecoveryKind) =>
    Array.from({ length: 7 }, (_, i) => rec.find((r) => r.kind === kind && r.loggedDate === addDaysISO(from7, i))?.minutes ?? 0);
  const dots = (total: number | null, lbs: number | null) => (total !== null && lbs !== null && goals.tdeeSex ? dotsScore(total, lbs, goals.tdeeSex) : null);

  return {
    sleep: sleepRow ? { durationMin: sleepRow.durationMin, rested: sleepRow.rested, targetMinH: goals.sleepTargetMinH, targetMaxH: goals.sleepTargetMaxH } : null,
    nutrition: {
      protein: dayFood.length ? computeDailyTotals(dayFood).protein : null,
      proteinGoal: goals.proteinGoalG,
      isToday: date === todayISO(),
      hourDecimal: hourDecimalNow(),
    },
    training: {
      done: weeks.filter((d) => d.state === "done").length,
      goal: goals.workoutsPerWeekGoal,
      anyWorkoutEver: ever,
      hardSetsLast7: volume[0].hardSets,
      priorHardSets: volume.slice(1).map((w) => w.hardSets),
    },
    recovery: {
      cardio: { adopted: cardioEver, minutesByDay: minutesByDay("cardio"), minutesGoal: goals.cardioMinutesGoal, daysGoal: goals.cardioDaysGoal },
      sauna: { adopted: saunaEver, minutesByDay: minutesByDay("sauna"), minutesGoal: goals.saunaMinutesGoal, daysGoal: goals.saunaDaysGoal },
    },
    strength: { fullTotal: totals[0], fullTotal30dAgo: totals[1], dotsNow: dots(totals[0], avgNow), dots30dAgo: dots(totals[1], avg30) },
    consistency: {
      anyFoodEver: anyFood > 0,
      daysWithFood: new Set(weekFood.map((e) => e.loggedDate)).size,
      weighIns: weekWeights.length,
      body: bodyProgress(body),
    },
  };
}
