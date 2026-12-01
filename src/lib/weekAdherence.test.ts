import { describe, expect, it } from "vitest";
import { judgeWeek, type WeekInput } from "./weekAdherence";

// Week of Sunday 2026-11-08.
const d = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
const week = (target: number, trained: number[], over: Partial<WeekInput> = {}) =>
  judgeWeek({
    start: d(8),
    target,
    today: d(30),
    trained: new Set(trained.map(d)),
    inProgress: new Set(),
    restWeekdays: [0],
    restDates: new Set(),
    ...over,
  });

describe("judgeWeek", () => {
  it("treats the one spare day of a 5-day week as flex", () => {
    const r = week(5, [9, 10, 12, 13, 14]);
    expect([...r.marks]).toEqual([[d(11), "flex"]]);
    expect(r.summary).toEqual({ done: 5, target: 5, level: null });
  });

  it("flags any untrained day of a 6-day week", () => {
    const r = week(6, [9, 10, 11, 13, 14]);
    expect([...r.marks]).toEqual([[d(12), "missed"]]);
    expect(r.summary.level).toBe("short");
  });

  it("marks a week under the minimum", () => {
    expect(week(6, [9, 11, 13]).summary.level).toBe("under");
  });

  it("highlights midweek only once the target is out of reach", () => {
    expect(week(5, [9], { today: d(11) }).summary.level).toBeNull();
    expect(week(6, [9], { today: d(11) }).summary.level).toBe("short");
  });

  it("never marks today, later days or a workout in progress", () => {
    const r = week(6, [9], { today: d(12), inProgress: new Set([d(10)]) });
    expect([...r.marks.keys()]).toEqual([d(11)]);
  });

  it("never marks a hand-set rest day, and it uses up the spare", () => {
    const r = week(5, [9, 10, 12, 13], { restDates: new Set([d(14)]) });
    expect([...r.marks]).toEqual([[d(11), "missed"]]);
    expect(r.summary.level).toBe("short");
  });

  it("counts a Sunday session toward the target", () => {
    const r = week(6, [8, 9, 10, 11, 12, 13]);
    expect(r.marks.get(d(14))).toBe("flex");
    expect(r.summary.level).toBeNull();
  });
});
