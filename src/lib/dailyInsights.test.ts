import { describe, expect, it } from "vitest";
import { dailyInsights, type InsightInput } from "./dailyInsights";

const base: InsightInput = {
  today: "2026-03-04",
  weekStart: "2026-03-01",
  streak: { current: 0, best: 0, days: [] },
  logged: new Set(["Protein", "Water"]),
  record: null,
  week: null,
  laggingGroup: null,
  weighInsThisWeek: null,
};
const day = (n: number, failed: ("Protein" | "Water")[]) => ({ date: `2026-03-0${n}`, failed, status: "locked" as const });

describe("dailyInsights", () => {
  it("says nothing without anything to say", () => {
    expect(dailyInsights(base)).toEqual([]);
  });
  it("gives one good and one bad", () => {
    const got = dailyInsights({ ...base, record: { exercise: "Bench", weight: 225, reps: 5 }, week: { done: 1, target: 5, level: "under" }, laggingGroup: "back" });
    expect(got.map((i) => i.id)).toEqual(["record", "week"]);
  });
  it("offers nothing positive after a day of missing everything", () => {
    const days = [day(2, []), day(3, ["Protein", "Water"])];
    const got = dailyInsights({ ...base, record: { exercise: "Bench", weight: 225, reps: 5 }, laggingGroup: "back", streak: { current: 0, best: 1, days } });
    expect(got.map((i) => i.tone)).toEqual(["bad"]);
  });
  it("flags an item missed twice in the last three finished days, not counting today", () => {
    const days = [day(1, ["Water"]), day(2, ["Water"]), day(3, []), day(4, ["Protein"])];
    expect(dailyInsights({ ...base, streak: { current: 0, best: 2, days } }).map((i) => i.id)).toEqual(["Water"]);
  });
  it("does not fault what is not logged", () => {
    const days = [day(2, ["Water"]), day(3, ["Water"])];
    expect(dailyInsights({ ...base, logged: new Set(), streak: { current: 0, best: 0, days } })).toEqual([]);
  });
});
