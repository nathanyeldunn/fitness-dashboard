import { nextActions, type NextAction } from "../dailyStatus/nextAction";
import { todayISO, weekdayOfISO } from "../dateUtils";
import { getBodyGoalHistory, modeAsOf } from "./bodyGoal";
import { getBodyWeightEntry } from "./bodyWeight";
import { getDailyStatusInputs } from "./dailyStatusInputs";
import { getGoalSettings } from "./goals";
import { getWaterEntry } from "./water";
import { getTodayWorkout } from "./todayWorkout";

/** Gathers today's context and returns what is worth doing now, most important first. */
export async function getNextActions(): Promise<NextAction[]> {
  const today = todayISO();
  const [inputs, workout, history, weightToday, water] = await Promise.all([
    getDailyStatusInputs(today),
    getTodayWorkout(),
    getBodyGoalHistory(),
    getBodyWeightEntry(today),
    getWaterEntry(today),
  ]);
  const waterGoal = (await getGoalSettings()).waterGoalGal * 128;
  const dayName = workout && workout.state === "next" ? (workout.dayLabel.includes("·") ? workout.dayLabel.split("·").pop()!.trim() : workout.dayLabel) : null;
  const n = new Date();
  return nextActions({
    sleepLogged: inputs.sleep !== null,
    hourDecimal: n.getHours() + n.getMinutes() / 60,
    protein: inputs.nutrition.protein ?? 0,
    proteinGoal: inputs.nutrition.proteinGoal,
    workoutName: dayName,
    mode: modeAsOf(history, today)?.mode ?? null,
    weighedToday: weightToday !== undefined,
    weighInsLast7: inputs.consistency.weighIns,
    cardio: inputs.recovery.cardio,
    sauna: inputs.recovery.sauna,
    weekdayIndex: weekdayOfISO(today),
    waterFraction: waterGoal > 0 ? (water?.ounces ?? 0) / waterGoal : 1,
  });
}
