import { addDaysISO, todayISO } from "../lib/dateUtils";
import { db } from "../lib/db/database";
import { getExerciseHistoryIndex } from "../lib/db/exerciseHistoryIndex";
import { getMuscleSnapshot } from "../lib/db/muscleData";
import { getOneRepMaxOverview, getStrengthSnapshot } from "../lib/db/strengthData";
import { SESSION_WEEKS, sessionsPerWeek } from "../lib/strengthGauge";

/** Everything the tab shows, as it stood on `asOf`. */
export async function loadStrength(asOf: string) {
  const monthAgo = addDaysISO(asOf, -7 * SESSION_WEEKS);
  // Where the month shown began: the numbers as the month before it closed.
  const baseDate = addDaysISO(`${asOf.slice(0, 7)}-01`, -1);
  const [snap, lifts, base, baseLifts, muscles, history, tagRows] = await Promise.all([
    getStrengthSnapshot(asOf),
    getOneRepMaxOverview(asOf),
    getStrengthSnapshot(baseDate),
    getOneRepMaxOverview(baseDate),
    getMuscleSnapshot(asOf),
    getExerciseHistoryIndex(),
    db.exerciseMuscleTags.toArray(),
  ]);
  const tags = new Map(tagRows.map((t) => [t.key, t]));
  const sessions = sessionsPerWeek(
    history.map((h) => ({ tag: tags.get(h.key) ?? null, dates: h.sessions.map((s) => s.date).filter((d) => d <= asOf) })),
    addDaysISO(monthAgo, 1),
  );
  const months = [...new Set([...history.flatMap((h) => h.sessions.map((s) => s.date.slice(0, 7))), todayISO().slice(0, 7)])].sort().reverse();
  return { asOf, baseDate, snap, lifts, base, baseLifts, muscles, sessions, months };
}

export type StrengthScreenData = Awaited<ReturnType<typeof loadStrength>>;
