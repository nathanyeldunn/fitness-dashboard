import type { MealType } from "./db/schema";

/** The meal most likely being logged at this hour, to preselect in "Add meal". */
export function mealForHour(hour: number): MealType {
  if (hour >= 4 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 15) return "lunch";
  if (hour >= 17 && hour < 21) return "dinner";
  return "snack";
}
