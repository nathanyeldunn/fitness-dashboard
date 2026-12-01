import { addDaysISO } from "./dateUtils";
import { epley1RM } from "./lifts";

export interface StreakResult {
  current: number;
  best: number;
}

/**
 * Consecutive days at or above the protein goal. Days with nothing logged are
 * absent from the map and break the streak. Today extends the streak once the
 * goal is hit; while still short, the streak is yesterday's run and is not
 * broken until the day ends.
 */
export function proteinStreak(proteinByDate: Map<string, number>, goal: number, todayISO: string): StreakResult {
  const hit = (d: string) => (proteinByDate.get(d) ?? 0) >= goal && goal > 0;
  let current = 0;
  let d = hit(todayISO) ? todayISO : addDaysISO(todayISO, -1);
  while (hit(d)) {
    current += 1;
    d = addDaysISO(d, -1);
  }
  const dates = [...proteinByDate.keys()].filter(hit).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const date of dates) {
    run = prev !== null && addDaysISO(prev, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }
  return { current, best: Math.max(best, current) };
}

/**
 * Consecutive weeks (Sunday starts) with at least `threshold` completed
 * training days (one number, or each week's own). The current week counts once it reaches the threshold; until
 * then the streak is the run of completed weeks before it.
 */
export function trainingWeekStreak(
  countByWeek: Map<string, number>,
  threshold: number | ((weekStart: string) => number),
  currentWeekStart: string,
): StreakResult {
  const needed = typeof threshold === "number" ? () => threshold : threshold;
  const hit = (w: string) => needed(w) > 0 && (countByWeek.get(w) ?? 0) >= needed(w);
  let current = 0;
  let w = hit(currentWeekStart) ? currentWeekStart : addDaysISO(currentWeekStart, -7);
  while (hit(w)) {
    current += 1;
    w = addDaysISO(w, -7);
  }
  const weeks = [...countByWeek.keys()].filter(hit).sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const week of weeks) {
    run = prev !== null && addDaysISO(prev, 7) === week ? run + 1 : 1;
    best = Math.max(best, run);
    prev = week;
  }
  return { current, best: Math.max(best, current) };
}

export interface PersonalRecord {
  exercise: string;
  date: string;
  weight: number;
  reps: number;
  e1RM: number;
  /** Best e1RM before this session. */
  previous: number;
}

interface HistoryLike {
  name: string;
  setType: string;
  sessions: { date: string; estimated1RM: number | null; sets: { weight: number | null; reps: number | null; role: string }[] }[];
}

/**
 * A PR is a session whose best estimated 1RM beats every earlier session of
 * that exercise. A first-ever session is a baseline, not a PR. Newest first.
 */
export function findPersonalRecords(histories: HistoryLike[]): PersonalRecord[] {
  const out: PersonalRecord[] = [];
  for (const h of histories) {
    if (h.setType !== "weightReps") continue;
    const asc = [...h.sessions].sort((a, b) => a.date.localeCompare(b.date));
    let best: number | null = null;
    for (const s of asc) {
      if (s.estimated1RM === null) continue;
      if (best !== null && s.estimated1RM > best) {
        let top: { weight: number; reps: number; v: number } | null = null;
        for (const set of s.sets) {
          if (set.role === "warmup" || set.weight === null || set.reps === null) continue;
          const v = epley1RM(set.weight, set.reps);
          if (!top || v > top.v) top = { weight: set.weight, reps: set.reps, v };
        }
        if (top) out.push({ exercise: h.name, date: s.date, weight: top.weight, reps: top.reps, e1RM: s.estimated1RM, previous: best });
      }
      if (best === null || s.estimated1RM > best) best = s.estimated1RM;
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
