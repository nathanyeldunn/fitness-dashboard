import { describe, expect, it } from "vitest";
import { judgeDay, lockedInStreak, streakTier, type Item } from "./lockedInStreak";

// 2026-03-01 is a Sunday.
const d = (n: number) => `2026-03-${String(n).padStart(2, "0")}`;
const run = (today: number, bad: number[], weekly: string[] = []) =>
  lockedInStreak(d(1), d(today), (date) => ({ failed: bad.map(d).includes(date) ? ["Water"] : [], passed: !bad.map(d).includes(date) }), (week) => (weekly.includes(week) ? ["Weigh-ins"] : []));

describe("lockedInStreak", () => {
  it("counts complete days", () => {
    expect(run(5, []).current).toBe(5);
  });
  it("forgives one imperfect day a week without counting it", () => {
    expect(run(5, [3]).current).toBe(4);
  });
  it("resets on the second", () => {
    const r = run(6, [2, 4]);
    expect(r.current).toBe(2);
    expect(r.best).toBe(2);
  });
  it("renews the grace day each Sunday", () => {
    expect(run(10, [3, 9]).current).toBe(8);
  });
  it("never breaks on today", () => {
    expect(run(5, [3, 5]).current).toBe(3);
  });
  it("lets a failed weekly check use the grace day", () => {
    expect(run(9, [], [d(1)]).current).toBe(9);
  });
  it("resets when the grace day is already used", () => {
    expect(run(9, [3], [d(1)]).current).toBe(2);
  });
  it("is empty without data", () => {
    expect(lockedInStreak(null, d(5), () => ({ failed: [], passed: true }), () => [])).toEqual({ current: 0, best: 0, days: [] });
  });
});

const ALL: Item[] = ["Training", "Protein", "Water", "Sleep", "Calories", "Supplements"];
const passes = (...failed: Item[]) => judgeDay(ALL, failed).passed;

describe("judgeDay", () => {
  it("passes on training, protein and water alone", () => {
    expect(passes("Sleep", "Calories", "Supplements")).toBe(true);
  });
  it("needs training and protein", () => {
    expect(passes("Training")).toBe(false);
    expect(passes("Protein")).toBe(false);
  });
  it("lets water slip only when all else is met", () => {
    expect(passes("Water")).toBe(true);
    expect(passes("Water", "Sleep")).toBe(false);
  });
  it("ignores what is not tracked", () => {
    expect(judgeDay(["Training", "Protein"], []).passed).toBe(true);
  });
});

describe("streakTier", () => {
  it("turns to fire at a week and gold past a month", () => {
    expect([6, 7, 30, 31].map(streakTier)).toEqual(["blue", "fire", "fire", "gold"]);
  });
});
