import { addDaysISO, weekdayOfISO } from "../dateUtils";
import { db } from "./database";
import { getCalendarDaysInRange, getManualRestDays } from "./calendar";
import { getCustomWorkoutsInRange } from "./customWorkouts";
import { getOneRepMaxTestOutcomes, type OneRepMaxTestOutcome } from "./trainingMaxes";

export type WeekDayState = "done" | "rest" | "planned" | "open";

export interface WeekDay {
  date: string;
  /** 0 = Sunday, matching the Data dashboard's weekly counts. */
  weekday: number;
  state: WeekDayState;
  /** Day name (part after "·" in the plan label) or custom workout title; empty for open days. */
  name: string;
  /** Result of a 1RM test logged that day (calendar colors: orange new max, red no gain). */
  outcome?: OneRepMaxTestOutcome;
}

/** Sunday that starts the week containing `dateISO`. Same week boundary the Data dashboard uses. */
export function weekStartOf(dateISO: string): string {
  return addDaysISO(dateISO, -weekdayOfISO(dateISO));
}

function shortName(label: string): string {
  const parts = label.split("·").map((s) => s.trim());
  return parts[parts.length - 1] || label;
}

/** Seven days from `startISO`: completed training (plan days and hand-built workouts), rest days, and upcoming planned days. */
export async function getWeekOverview(startISO: string): Promise<WeekDay[]> {
  const endISO = addDaysISO(startISO, 6);
  const [calDays, rests, customs] = await Promise.all([
    getCalendarDaysInRange(startISO, endISO),
    getManualRestDays(startISO, endISO),
    getCustomWorkoutsInRange(startISO, endISO),
  ]);
  const days = await db.days.bulkGet([...new Set(calDays.map((c) => c.dayId))]);
  const dayById = new Map(days.filter((d): d is NonNullable<typeof d> => !!d).map((d) => [d.id, d]));
  const outcomes = await getOneRepMaxTestOutcomes(
    calDays.filter((c) => c.status === "completed").map((c) => c.dayId),
    customs.filter((w) => w.status === "completed").map((w) => w.id),
  );
  const restDates = new Set(rests.map((r) => r.date));

  return Array.from({ length: 7 }, (_, i) => {
    const date = addDaysISO(startISO, i);
    const weekday = weekdayOfISO(date);
    const planned = calDays.filter((c) => c.scheduledDate === date).map((c) => ({ c, d: dayById.get(c.dayId) }));
    const doneCal = planned.find((p) => p.c.status === "completed" && p.d?.kind === "training");
    const doneCustom = customs.find((w) => w.date === date && w.status === "completed");
    if (doneCal?.d) {
      return { date, weekday, state: "done", name: shortName(doneCal.d.label), outcome: outcomes.byDayId.get(doneCal.c.dayId) };
    }
    if (doneCustom) {
      return { date, weekday, state: "done", name: doneCustom.title, outcome: outcomes.byCustomWorkoutId.get(doneCustom.id) };
    }
    const training = planned.find((p) => p.d?.kind === "training" && p.c.status !== "completed");
    if (restDates.has(date) || (!training && planned.some((p) => p.d?.kind === "rest"))) return { date, weekday, state: "rest", name: "Rest" };
    if (training?.d) return { date, weekday, state: "planned", name: shortName(training.d.label) };
    return { date, weekday, state: "open", name: "" };
  });
}
