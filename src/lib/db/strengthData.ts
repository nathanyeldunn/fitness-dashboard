import { db } from "./database";
import { getExerciseHistoryIndex } from "./exerciseHistoryIndex";
import { getAllBodyWeightEntries, getRollingAverage } from "./bodyWeight";
import { getGoalSettings } from "./goals";
import { addDaysISO, todayISO } from "../dateUtils";
import type { CanonicalLift } from "../lifts";
import { BIG_3, BIG_4, bestAsOf, strictLiftFromName, type E1RMPoint } from "../strength";

export interface StrengthSnapshot {
  /** Per-lift best-ever e1RM (barbells and the 1000 lb club). Null = no data. */
  bestEver: Record<CanonicalLift, number | null>;
  /** Per-lift best over the last 90 days (Trends card and DOTS). */
  recent: Record<CanonicalLift, number | null>;
  bestEverTotal: number;
  /** Big 3 total from the 90-day numbers, or null if any Big 3 lift has no recent data. */
  recentTotal: number | null;
  /** Same 90-day total as of 30 days ago, for the trend delta. */
  recentTotal30dAgo: number | null;
  /** Weekly recent-total samples, oldest first, for the sparkline (null where a lift lacked data). */
  sparkline: (number | null)[];
  bodyweightLbs: number | null;
  sex: "male" | "female" | null;
  weekly: { hardSets: number; tonnage: number };
}

const RECENT_WINDOW_DAYS = 90;

/** All e1RM data points per lift: per-session Strength Index (or plain Epley when no RPE) plus logged 1RM tests. Falls back to the latest manual training max only when a lift has nothing else. */
async function collectPoints(): Promise<{ points: Record<CanonicalLift, E1RMPoint[]>; weekly: { hardSets: number; tonnage: number } }> {
  const points: Record<CanonicalLift, E1RMPoint[]> = { squat: [], bench: [], deadlift: [], ohp: [] };
  const weekly = { hardSets: 0, tonnage: 0 };
  const weekStart = addDaysISO(todayISO(), -6);

  const [history, trainingMaxes] = await Promise.all([getExerciseHistoryIndex(), db.trainingMaxes.toArray()]);

  for (const h of history) {
    const lift = strictLiftFromName(h.name);
    if (!lift || h.setType !== "weightReps") continue;
    for (const s of h.sessions) {
      const value = s.strengthIndex ?? s.estimated1RM;
      if (value !== null && value > 0) points[lift].push({ date: s.date, value });
      if (s.date >= weekStart) {
        weekly.hardSets += s.hardSets;
        weekly.tonnage += s.volumeLoad;
      }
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
  return { points, weekly };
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

export async function getStrengthSnapshot(): Promise<StrengthSnapshot> {
  const today = todayISO();
  const { points, weekly } = await collectPoints();

  const at = (asOf: string, window: number | null) => {
    const out = {} as Record<CanonicalLift, number | null>;
    for (const l of BIG_4) out[l] = bestAsOf(points[l], asOf, window, addDaysISO);
    return out;
  };
  const round = (v: number | null) => (v === null ? null : Math.round(v));
  const roundAll = (r: Record<CanonicalLift, number | null>) => {
    const out = {} as Record<CanonicalLift, number | null>;
    for (const l of BIG_4) out[l] = round(r[l]);
    return out;
  };

  const bestEver = roundAll(at(today, null));
  const recent = roundAll(at(today, RECENT_WINDOW_DAYS));
  const bestEverTotal = BIG_3.reduce((s, l) => s + (bestEver[l] ?? 0), 0);

  const sparkline: (number | null)[] = [];
  for (let i = 7; i >= 0; i--) sparkline.push(totalOf(roundAll(at(addDaysISO(today, -7 * i), RECENT_WINDOW_DAYS))));

  const [avg, allWeights, goals] = await Promise.all([getRollingAverage(today, 7), getAllBodyWeightEntries(), getGoalSettings()]);
  let bodyweightLbs: number | null = null;
  if (avg && avg.daysCounted >= 3) bodyweightLbs = avg.averageLbs;
  else {
    const latest = [...allWeights].sort((a, b) => a.loggedDate.localeCompare(b.loggedDate)).pop();
    bodyweightLbs = latest?.weightLbs ?? avg?.averageLbs ?? null;
  }

  return {
    bestEver,
    recent,
    bestEverTotal,
    recentTotal: totalOf(recent),
    recentTotal30dAgo: totalOf(roundAll(at(addDaysISO(today, -30), RECENT_WINDOW_DAYS))),
    sparkline,
    bodyweightLbs,
    sex: goals.tdeeSex,
    weekly,
  };
}
