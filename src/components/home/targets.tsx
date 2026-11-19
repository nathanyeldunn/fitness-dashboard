import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getProgression, getRecentSessions, type ExerciseProgression } from "../../lib/db/progressionLookup";
import type { TodayWorkout } from "../../lib/db/todayWorkout";

/** A plan exercise's suggested load for today, from the same progression logic the workout log uses. */
export interface Target {
  id: string;
  name: string;
  prog: ExerciseProgression;
  /** Heaviest working-set weight last session; null when there is no history. */
  lastWeight: number | null;
}

export function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}

export async function loadTargets(workout: TodayWorkout): Promise<Target[]> {
  const today = todayISO();
  // A day already logged today must not count its own sets as history; a queued day may use anything logged today.
  const before = workout.state === "logged" ? today : addDaysISO(today, 1);
  return Promise.all(
    workout.exercises.map(async (e) => {
      const [prog, last] = await Promise.all([
        getProgression(e.name, before, { repsText: e.reps, rpeText: e.rpe, loadText: e.load }),
        getRecentSessions(e.name, before, 1),
      ]);
      const weights = last[0]?.sets.map((s) => s.weight) ?? [];
      return { id: e.id, name: e.name, prog, lastWeight: weights.length > 0 ? Math.max(...weights) : null };
    }),
  );
}

/** "x 5 @ 8" */
export function targetReps(t: Target): string {
  const s = t.prog.suggestion;
  if (s.reps === null) return "";
  return `x ${s.reps}${s.rpe !== null ? ` @ ${num(s.rpe)}` : ""}`;
}

export function TargetDelta({ t }: { t: Target }) {
  const w = t.prog.suggestion.weight;
  if (w === null || t.lastWeight === null || t.prog.suggestion.source !== "history") return null;
  const d = w - t.lastWeight;
  if (d === 0) return <span className="pw__label">same</span>;
  return <span className={d > 0 ? "orm__up" : "orm__down"}>{`${d > 0 ? "+" : "−"}${num(Math.abs(d))}`}</span>;
}

export function MethodTag({ t }: { t: Target }) {
  return <span className={`tt__tag tt__tag--${t.prog.method}`}>{t.prog.method === "rpe" ? "e1RM" : "double"}</span>;
}
