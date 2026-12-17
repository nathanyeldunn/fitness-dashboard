import { describe, expect, it } from "vitest";
import { mealForHour } from "./mealTime";

describe("mealForHour", () => {
  it("picks the meal by time of day", () => {
    expect([7, 12, 16, 19, 23, 2].map(mealForHour)).toEqual(["breakfast", "lunch", "snack", "dinner", "snack", "snack"]);
  });
});
