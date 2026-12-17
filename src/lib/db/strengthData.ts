import { db } from "./database";
import { getExerciseHistoryIndex } from "./exerciseHistoryIndex";
import { getAllBodyWeightEntries, getRollingAverage } from "./bodyWeight";
import { getGoalSettings } from "./goals";
import { addDaysISO, todayISO } from "../dateUtils";
import type { CanonicalLift } from "../lifts";
import { weeklyVolumeByGroup, type GroupVolume, type MuscleGroup, type WeeklyExerciseVolume } from "../muscles";
import { BIG_3, BIG_4, currentE1RM, roundTo5, strictLiftFromName, type E1RMPoint } from "../strength";

export interface StrengthSnapshot {
  /** Per-lift current e1RM, rounded to 5 lb: best of the 4 weeks ending at each lift's latest session. Null = no data. */
  current: Record<CanonicalLift, number | null>;
  /** Latest logged training max per lift, rounded to 5 lb. Drives the barbells and the 1000 lb club. */
  trainingMax: Record<CanonicalLift, number | null>;
  /** Big 3 total of the training maxes (0 for lifts with none). */
  trainingMaxTotal: number;
  /** Big 3 total only if every Big 3 lift has data (needed for DOTS and the Trends total). */
  fullTotal: number | null;
  /** Same full total as of 30 days ago, for the trend delta. */
  fullTotal30dAgo: number | null;
  /** Weekly recent-total samples, oldest first, for the sparkline (null where a lift lacked data). */
  sparkline: (number | null)[];
  bodyweightLbs: number | null;
  sex: "male" | "female" | null;
  weekly: { hardSets: number; tonnage: number };
  /** The same weekly volume split across muscle groups using your exercise tags. */
  weeklyByGroup: { groups: Record<MuscleGroup, GroupVolume>; untagged: GroupVolume };
}

/** All e1RM data points per lift: per-session Strength Index (or plain Epley when no RPE) plus logged 1RM tests. Falls back to the latest manual training max only when a lift has nothing else. */
async function collectPoints(asOf: string = todayISO()): Promise<{ points: Record<CanonicalLift, E1RMPoint[]>; weekly: { hardSets: number; tonnage: number }; weeklyRows: WeeklyExerciseVolume[] }> {
  const points: Record<CanonicalLift, E1RMPoint[]> = { squat: [], bench: [], deadlift: [], ohp: [] };
  const weekly = { hardSets: 0, tonnage: 0 };
  const weeklyRows: WeeklyExerciseVolume[] = [];
  const weekStart = addDaysISO(asOf, -6);

  const [history, allMaxes, tagRows] = await Promise.all([getExerciseHistoryIndex(), db.trainingMaxes.toArray(), db.exerciseMuscleTags.toArray()]);
  const trainingMaxes = allMaxes.filter((t) => t.createdAt.slice(0, 10) <= asOf);
  const tagByKey = new Map(tagRows.map((t) => [t.key, { primary: t.primary, secondary: t.secondary }]));

  for (const h of history) {
    if (h.setType !== "weightReps") continue;
    // Weekly volume covers every weighted exercise; only the strength e1RM is limited to the competition-style lifts.
    let exTonnage = 0;
    let exHard = 0;
    for (const s of h.sessions) {
      if (s.date >= weekStart && s.date <= asOf) {
        exTonnage += s.volumeLoad;
        exHard += s.hardSets;
      }
    }
    weekly.hardSets += exHard;
    weekly.tonnage += exTonnage;
    if (exTonnage > 0 || exHard > 0) weeklyRows.push({ tonnage: exTonnage, hardSets: exHard, tag: tagByKey.get(h.key) ?? null });
    const lift = strictLiftFromName(h.name);
    if (!lift) continue;
    for (const s of h.sessions) {
      const value = s.strengthIndex ?? s.estimated1RM;
      if (value !== null && value > 0) points[lift].push({ date: s.date, value });
    }
  }

  for (const t of trainingMaxes) {
    if (t.source === "epley") points[t.lift].push({ date: t.createdAt.slice(0, 10), value: t.value });
  }
  for (const lift of BIG_4) {
    if (points[lift].length > 0) continue;
    const manual = trainingMaxes.filter((t) => t.lift === lift).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const latest = manual[manual.length - 1];
    if (latest) points[lift].push({ date: latest.createdAt.slice(0, 10), value: latest.value });
  }
  return { points, weekly, weeklyRows };
}

function totalOf(values: Record<CanonicalLift, number | null>): number | null {
  let sum = 0;
  for (const l of BIG_3) {
    const v = values[l];
    if (v === null) return null;
    sum += v;
  }
  return sum;
}

/** Big 3 e1RM total (rounded like the snapshot) as of each date; null where any lift has no data yet. One history read for all dates. */
export async function getBigThreeTotalsAt(dates: string[]): Promise<(number | null)[]> {
  const { points } = await collectPoints();
  return dates.map((asOf) => {
    const out = {} as Record<CanonicalLift, number | null>;
    for (const l of BIG_4) {
      const v = currentE1RM(points[l], asOf, addDaysISO);
      out[l] = v === null ? null : roundTo5(v);
    }
    return totalOf(out);
  });
}

export async function getStrengthSnapshot(today: string = todayISO()): Promise<StrengthSnapshot> {
  const { points, weekly, weeklyRows } = await collectPoints(today);

  const at = (asOf: string) => {
    const out = {} as Record<CanonicalLift, number | null>;
    for (const l of BIG_4) {
      const v = currentE1RM(points[l], asOf, addDaysISO);
      out[l] = v === null ? null : roundTo5(v);
    }
    return out;
  };

  const current = at(today);

  const maxes = (await db.trainingMaxes.toArray()).filter((t) => t.createdAt.slice(0, 10) <= today).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const trainingMax = {} as Record<CanonicalLift, number | null>;
  for (const l of BIG_4) {
    const latest = maxes.filter((t) => t.lift === l).pop();
    trainingMax[l] = latest ? roundTo5(latest.value) : null;
  }

  const sparkline: (number | null)[] = [];
  for (let i = 7; i >= 0; i--) sparkline.push(totalOf(at(addDaysISO(today, -7 * i))));

  const [avg, allWeights, goals] = await Promise.all([getRollingAverage(today, 7), getAllBodyWeightEntries(), getGoalSettings()]);
  let bodyweightLbs: number | null = null;
  if (avg && avg.daysCounted >= 3) bodyweightLbs = avg.averageLbs;
  else {
    const latest = allWeights.filter((w) => w.loggedDate <= today).sort((a, b) => a.loggedDate.localeCompare(b.loggedDate)).pop();
    bodyweightLbs = latest?.weightLbs ?? avg?.averageLbs ?? null;
  }

  return {
    current,
    trainingMax,
    trainingMaxTotal: BIG_3.reduce((sum, l) => sum + (trainingMax[l] ?? 0), 0),
    fullTotal: totalOf(current),
    fullTotal30dAgo: totalOf(at(addDaysISO(today, -30))),
    sparkline,
    bodyweightLbs,
    sex: goals.tdeeSex,
    weekly,
    weeklyByGroup: weeklyVolumeByGroup(weeklyRows),
  };
}

export interface OneRepMaxLift {
  /** Current e1RM rounded to 5 lb (same number as `StrengthSnapshot.current`). Null = no data. */
  current: number | null;
  /** Weekly current-e1RM samples, oldest first, last 12 weeks (null where there was no data yet). */
  series: (number | null)[];
  /** Latest logged 1RM test (a training max saved from a test-flagged exercise), or null if never tested. */
  lastTest: { date: string; value: number } | null;
  /** current minus the reference value; null when there is no reference. */
  delta: number | null;
  /** What the delta is measured against. */
  deltaBasis: "test" | "4weeks" | null;
}

export const ONE_RM_SERIES_WEEKS = 12;

/** Per-lift e1RM overview for the 1RMs widget: current value, 12-week series, last test and the change since that test (or since 4 weeks ago when never tested). */
export async function getOneRepMaxOverview(today: string = todayISO()): Promise<Record<CanonicalLift, OneRepMaxLift>> {
  const [{ points }, allMaxes] = await Promise.all([collectPoints(today), db.trainingMaxes.toArray()]);
  const trainingMaxes = allMaxes.filter((t) => t.createdAt.slice(0, 10) <= today);
  const out = {} as Record<CanonicalLift, OneRepMaxLift>;
  for (const lift of BIG_4) {
    const at = (asOf: string) => {
      const v = currentE1RM(points[lift], asOf, addDaysISO);
      return v === null ? null : roundTo5(v);
    };
    const current = at(today);
    const series: (number | null)[] = [];
    for (let i = ONE_RM_SERIES_WEEKS - 1; i >= 0; i--) series.push(at(addDaysISO(today, -7 * i)));
    const tests = trainingMaxes.filter((t) => t.lift === lift && t.sourceExerciseId !== null).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const latest = tests[tests.length - 1];
    const lastTest = latest ? { date: latest.createdAt.slice(0, 10), value: roundTo5(latest.value) } : null;
    let delta: number | null = null;
    let deltaBasis: OneRepMaxLift["deltaBasis"] = null;
    if (current !== null && lastTest) {
      delta = current - lastTest.value;
      deltaBasis = "test";
    } else if (current !== null) {
      const prior = at(addDaysISO(today, -28));
      if (prior !== null) {
        delta = current - prior;
        deltaBasis = "4weeks";
      }
    }
    out[lift] = { current, series, lastTest, delta, deltaBasis };
  }
  return out;
}
