import { db } from "./database";
import type { ExerciseSetType, PerformedSetRecord, PerformedSetRole } from "./schema";
import { epley1RM } from "../lifts";
import { parseNum, rollupSession } from "./progressiveOverload";

export interface LoggedSet {
  setNumber: number;
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  role: PerformedSetRole;
}

export interface ExerciseSession {
  date: string;
  sets: LoggedSet[];
  /** Best plain-Epley 1RM among the day's working sets. Null for timed/assisted exercises or if no set had weight × reps. */
  estimated1RM: number | null;
  /** The RPE-adjusted per-session e1RM the rest of the app calls Strength Index. Null if no working set had an RPE. */
  strengthIndex: number | null;
  volumeLoad: number;
  /** Highest reps in a non-warm-up set (weight/reps exercises). Lets bodyweight rep work with no load be tracked. */
  bestReps: number | null;
  /** Longest hold in seconds among non-warm-up sets (timed exercises only). */
  bestHold: number | null;
  /** Working sets at RPE 7 or higher (same definition progressive overload uses). */
  hardSets: number;
}

export interface ExerciseHistory {
  /** Lower-cased trimmed name — same identity rule as "last time you did this". */
  key: string;
  /** Name as most recently logged. */
  name: string;
  setType: ExerciseSetType;
  /** Newest first. */
  sessions: ExerciseSession[];
}

function maxOrNull(values: (number | null)[]): number | null {
  const nums = values.filter((v): v is number => v !== null && v > 0);
  return nums.length === 0 ? null : Math.max(...nums);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Every exercise that has at least one logged set, with its sessions grouped by
 * calendar date (plan days by their scheduled date, from-scratch workouts by
 * theirs). Read-only rollup over existing data; nothing here is stored.
 */
export async function getExerciseHistoryIndex(): Promise<ExerciseHistory[]> {
  const [exercises, calendarDays, customExercises, customWorkouts, performedSets] = await Promise.all([
    db.exercises.toArray(),
    db.calendarDays.toArray(),
    db.customExercises.toArray(),
    db.customWorkouts.toArray(),
    db.performedSets.toArray(),
  ]);

  const dateByDayId = new Map(calendarDays.map((c) => [c.dayId, c.scheduledDate]));
  const dateByCustomId = new Map(customWorkouts.map((w) => [w.id, w.date]));

  const info = new Map<string, { name: string; setType: ExerciseSetType; date: string }>();
  for (const ex of exercises) {
    const date = dateByDayId.get(ex.dayId);
    if (date) info.set(ex.id, { name: ex.name, setType: ex.setType ?? "weightReps", date });
  }
  for (const ex of customExercises) {
    const date = dateByCustomId.get(ex.customWorkoutId);
    if (date) info.set(ex.id, { name: ex.name, setType: ex.setType ?? "weightReps", date });
  }

  const byKey = new Map<
    string,
    { name: string; nameDate: string; setType: ExerciseSetType; byDate: Map<string, PerformedSetRecord[]> }
  >();
  for (const s of performedSets) {
    if (!(s.completed ?? true)) continue;
    const meta = info.get(s.exerciseId);
    if (!meta) continue;
    const key = meta.name.trim().toLowerCase();
    if (!key) continue;
    let entry = byKey.get(key);
    if (!entry) {
      entry = { name: meta.name.trim(), nameDate: meta.date, setType: meta.setType, byDate: new Map() };
      byKey.set(key, entry);
    }
    if (meta.date >= entry.nameDate) {
      entry.name = meta.name.trim();
      entry.nameDate = meta.date;
      entry.setType = meta.setType;
    }
    const list = entry.byDate.get(meta.date) ?? [];
    list.push(s);
    entry.byDate.set(meta.date, list);
  }

  const result: ExerciseHistory[] = [];
  for (const [key, entry] of byKey) {
    const sessions: ExerciseSession[] = [];
    for (const [date, sets] of entry.byDate) {
      const ordered = [...sets].sort((a, b) => a.setNumber - b.setNumber);
      const logged: LoggedSet[] = ordered.map((s) => ({
        setNumber: s.setNumber,
        weight: parseNum(s.weight),
        reps: parseNum(s.reps),
        rpe: parseNum(s.rpe),
        role: s.setRole ?? "working",
      }));
      if (!logged.some((s) => s.weight !== null || s.reps !== null)) continue;

      let estimated1RM: number | null = null;
      if (entry.setType === "weightReps") {
        for (const s of logged) {
          if (s.role === "warmup" || s.weight === null || s.reps === null) continue;
          const v = epley1RM(s.weight, s.reps);
          if (v > 0 && (estimated1RM === null || v > estimated1RM)) estimated1RM = v;
        }
      }
      const rollup = entry.setType === "weightReps" ? rollupSession(date, sets) : null;
      sessions.push({
        date,
        sets: logged,
        estimated1RM: estimated1RM === null ? null : round1(estimated1RM),
        strengthIndex: rollup?.sessionE1RM == null ? null : round1(rollup.sessionE1RM),
        volumeLoad: Math.round(rollup?.sessionVolumeLoad ?? 0),
        hardSets: rollup?.sessionHardSets ?? 0,
        bestReps: entry.setType === "weightReps" || entry.setType === "repsOnly" ? maxOrNull(logged.filter((s) => s.role !== "warmup").map((s) => s.reps)) : null,
        bestHold: entry.setType === "timed" ? maxOrNull(logged.filter((s) => s.role !== "warmup").map((s) => s.reps)) : null,
      });
    }
    if (sessions.length === 0) continue;
    sessions.sort((a, b) => b.date.localeCompare(a.date));
    result.push({ key, name: entry.name, setType: entry.setType, sessions });
  }

  return result.sort((a, b) => b.sessions[0].date.localeCompare(a.sessions[0].date));
}
