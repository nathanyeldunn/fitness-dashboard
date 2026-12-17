import { buildTrend, spanChange, trailingAverage, weeklyChange, type WeightPoint } from "../lib/bodyweightTrend";
import { sleepScore } from "../lib/dailyStatus/sleep";
import { addDaysISO } from "../lib/dateUtils";
import { getAllBodyWeightEntries } from "../lib/db/bodyWeight";
import { getGoalSettings } from "../lib/db/goals";
import { getRecoveryEntriesInRange, hasEverLogged } from "../lib/db/recovery";
import type { RecoveryKind } from "../lib/db/schema";
import { getSleepEntriesInRange } from "../lib/db/sleep";
import { mean, recoveryScore } from "../lib/recoveryDay";

const days = (end: string, count: number) => Array.from({ length: count }, (_, i) => addDaysISO(end, i - count + 1));

/** Everything the Body tab shows, as of `today`. */
export async function loadBody(today: string) {
  const from = addDaysISO(today, -13);
  const [weights, sleep, recovery, goals, cardioEver, saunaEver] = await Promise.all([
    getAllBodyWeightEntries(),
    getSleepEntriesInRange(from, today),
    getRecoveryEntriesInRange(from, today),
    getGoalSettings(),
    hasEverLogged("cardio"),
    hasEverLogged("sauna"),
  ]);
  const points: WeightPoint[] = weights.map((w) => ({ date: w.loggedDate, lbs: w.weightLbs }));
  const nights = new Map(sleep.map((s) => [s.wakeDate, s]));
  const minutes = (kind: RecoveryKind, date: string) => recovery.find((r) => r.kind === kind && r.loggedDate === date)?.minutes ?? 0;

  const sleepOn = (date: string) => {
    const n = nights.get(date);
    return n ? Math.round(sleepScore({ durationMin: n.durationMin, rested: n.rested, targetMinH: goals.sleepTargetMinH, targetMaxH: goals.sleepTargetMaxH }).score) : null;
  };
  const recoveryOn = (date: string) =>
    recoveryScore(
      sleepOn(date),
      { minutes: minutes("cardio", date), goalMinutes: goals.cardioMinutesGoal, adopted: cardioEver },
      { minutes: minutes("sauna", date), goalMinutes: goals.saunaMinutesGoal, adopted: saunaEver },
    );

  const week = days(today, 7);
  const before = days(addDaysISO(today, -7), 7);
  const lastNight = [...week].reverse().find((d) => nights.has(d));

  // Sessions are days that met the minute goal, in the Sunday-start week.
  const sunday = addDaysISO(today, -new Date(`${today}T00:00:00Z`).getUTCDay());
  const thisWeek = week.filter((d) => d >= sunday);
  const sessions = (kind: RecoveryKind, dates: string[]) => {
    const goal = kind === "cardio" ? goals.cardioMinutesGoal : goals.saunaMinutesGoal;
    return dates.filter((d) => minutes(kind, d) >= goal).length;
  };
  const modality = (kind: RecoveryKind) => ({
    done: sessions(kind, thisWeek),
    goal: kind === "cardio" ? goals.cardioDaysGoal : goals.saunaDaysGoal,
    // Against the same days of last week, so a week in progress compares fairly.
    lastWeek: sessions(kind, thisWeek.map((d) => addDaysISO(d, -7))),
    adopted: kind === "cardio" ? cardioEver : saunaEver,
  });

  const month = buildTrend(points, today, 30);
  return {
    today,
    weight: {
      average: trailingAverage(points, today, 7),
      change: weeklyChange(points, today),
      weekAverages: week.flatMap((date) => {
        const value = trailingAverage(points, date, 7);
        return value === null ? [] : [{ date, value }];
      }),
      month,
      monthChange: spanChange(month),
      today: weights.find((w) => w.loggedDate === today)?.weightLbs ?? null,
    },
    sleep: {
      night: lastNight ? { ...nights.get(lastNight)!, score: sleepOn(lastNight)! } : null,
      averageMin: mean(week.map((d) => nights.get(d)?.durationMin ?? null)),
      score: mean(week.map(sleepOn)),
      scoreBefore: mean(before.map(sleepOn)),
    },
    recovery: {
      days: week.map((date) => ({ date, score: recoveryOn(date) })),
      average: mean(week.map(recoveryOn)),
      before: mean(before.map(recoveryOn)),
    },
    cardio: modality("cardio"),
    sauna: modality("sauna"),
  };
}

export type BodyData = Awaited<ReturnType<typeof loadBody>>;
