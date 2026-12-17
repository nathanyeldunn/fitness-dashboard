import type { LastPerformance } from "../../lib/db/exerciseHistory";
import type { ExerciseRecord } from "../../lib/db/schema";
import type { TodayWorkout } from "../../lib/db/todayWorkout";

/** "3 × 8-10" from the parsed set/rep strings; whichever half is missing is simply omitted. */
export function setsReps(ex: ExerciseRecord): string {
  const sets = ex.workingSets?.trim();
  const reps = ex.reps?.trim();
  if (sets && reps) return `${sets} × ${reps}`;
  return sets || reps || "";
}

/** "225 × 5/5/4" when the weight was constant, else "225×5, 230×3". */
export function lastSummary(p: LastPerformance): string {
  const sets = p.sets;
  const w = sets[0]?.weight;
  if (sets.every((s) => s.weight === w)) {
    return `${w ?? ""} × ${sets.map((s) => s.reps ?? "–").join("/")}`.trim();
  }
  return sets.map((s) => `${s.weight ?? "–"}×${s.reps ?? "–"}`).join(", ");
}

/** The part of the label after "·" is the day's name; before it, "Day N". Same split the Calendar's Today card uses. */
export function splitLabel(w: TodayWorkout) {
  const [head, tail] = w.dayLabel.includes("·") ? w.dayLabel.split("·").map((s) => s.trim()) : [w.dayLabel, ""];
  return {
    name: tail || head,
    weekDay: [w.weekLabel, tail ? head : ""].filter(Boolean).join(", "),
  };
}
