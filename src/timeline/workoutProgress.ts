import type { PerformedSetRecord } from "../lib/db/schema";

/** Leading number of a parsed set count ("3", "2-3"); 1 when there is none, like the set loggers. */
export function parseSetCount(value: string | null): number {
  const n = Number(/\d+/.exec(value ?? "")?.[0]);
  return n > 0 ? n : 1;
}

/** Working and drop sets done against planned. Warm-ups never count. */
export function setProgress(exercises: { id: string; workingSets: string | null }[], sets: PerformedSetRecord[]): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const ex of exercises) {
    const logged = sets.filter((s) => s.exerciseId === ex.id && (s.setRole ?? "working") !== "warmup");
    const completed = logged.filter((s) => s.completed ?? true).length;
    done += completed;
    total += Math.max(parseSetCount(ex.workingSets), logged.length);
  }
  return { done, total };
}
