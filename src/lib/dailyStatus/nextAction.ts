/** The single "next best action" card (DAILY_STATUS_SPEC.md section 4). Pure: first rule that fires wins. */
import type { BodyGoalMode } from "../db/schema";
import type { ModalityInput } from "./types";

export interface NextActionContext {
  /** Sleep logged for today's wake date. */
  sleepLogged: boolean;
  hourDecimal: number;
  protein: number;
  proteinGoal: number;
  /** Plan day queued for today and not yet done; null when none or already done. */
  workoutName: string | null;
  mode: BodyGoalMode | null;
  weighedToday: boolean;
  weighInsLast7: number;
  cardio: ModalityInput;
  sauna: ModalityInput;
  /** Days since Sunday, 0-6 (today's index in the Sunday-start week). */
  weekdayIndex: number;
  waterFraction: number;
}

export type NextActionRoute = "expand-recovery" | "log-food" | "expand-today-workout" | "expand-bodyweight" | "expand-water";

export interface NextAction {
  id: "sleep" | "protein" | "workout" | "weight" | "cardio" | "sauna" | "water" | "none";
  title: string;
  route: NextActionRoute | null;
}

/** Weekly (Sunday-start) credit for a modality vs where you should be by now; behind when short by more than a day. */
export function behindPace(m: ModalityInput, weekdayIndex: number): boolean {
  if (!m.adopted || !(m.minutesGoal > 0) || !(m.daysGoal > 0)) return false;
  const elapsed = weekdayIndex + 1;
  const thisWeek = m.minutesByDay.slice(-elapsed);
  const credit = thisWeek.reduce((s, x) => s + Math.min(1, Math.max(0, x) / m.minutesGoal), 0);
  return (elapsed * m.daysGoal) / 7 - credit > 1;
}

/** Everything worth doing now, most important first. */
export function nextActions(c: NextActionContext): NextAction[] {
  const out: NextAction[] = [];
  if (!c.sleepLogged) out.push({ id: "sleep", title: "Log last night's sleep", route: "expand-recovery" });
  const pace = Math.min(1, Math.max(0, (c.hourDecimal - 7) / 14));
  const targetNow = c.proteinGoal * Math.max(pace, 0.3);
  if (c.hourDecimal >= 11 && c.protein < 0.8 * targetNow) {
    out.push({ id: "protein", title: `${Math.max(0, Math.round(c.proteinGoal - c.protein))} g protein left`, route: "log-food" });
  }
  if (c.workoutName) out.push({ id: "workout", title: `Start ${c.workoutName}`, route: "expand-today-workout" });
  if (c.mode && !c.weighedToday && c.weighInsLast7 < 3) out.push({ id: "weight", title: "Log your weight", route: "expand-bodyweight" });
  if (behindPace(c.cardio, c.weekdayIndex)) out.push({ id: "cardio", title: "Add cardio", route: "expand-recovery" });
  if (behindPace(c.sauna, c.weekdayIndex)) out.push({ id: "sauna", title: "Add sauna", route: "expand-recovery" });
  if (c.hourDecimal >= 15 && c.waterFraction < 0.5) out.push({ id: "water", title: "Drink some water", route: "expand-water" });
  return out;
}

export function nextAction(c: NextActionContext): NextAction {
  return nextActions(c)[0] ?? { id: "none", title: "You're on track today", route: null };
}
