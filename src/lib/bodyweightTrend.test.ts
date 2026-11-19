import { describe, expect, it } from "vitest";
import { buildTrend, spanChange, trailingAverage, weeklyChange } from "./bodyweightTrend";

const e = (date: string, lbs: number) => ({ date, lbs });

describe("trailingAverage", () => {
  it("averages only logged days in the window", () => {
    const entries = [e("2026-11-10", 180), e("2026-11-12", 182), e("2026-11-01", 170)];
    expect(trailingAverage(entries, "2026-11-12", 7)).toBe(181);
  });
  it("returns null when nothing is logged in the window", () => {
    expect(trailingAverage([e("2026-10-01", 180)], "2026-11-12", 7)).toBeNull();
  });
});

describe("weeklyChange", () => {
  it("compares this week's average to last week's", () => {
    const entries = [e("2026-11-05", 183), e("2026-11-12", 182)];
    expect(weeklyChange(entries, "2026-11-12")).toBe(-1);
  });
  it("is null without a prior week", () => {
    expect(weeklyChange([e("2026-11-12", 182)], "2026-11-12")).toBeNull();
  });
});

describe("buildTrend", () => {
  it("returns logged days in range, oldest first, with averages", () => {
    const entries = [e("2026-11-12", 182), e("2026-11-10", 180), e("2026-09-01", 190)];
    const t = buildTrend(entries, "2026-11-12", 30);
    expect(t.map((p) => p.date)).toEqual(["2026-11-10", "2026-11-12"]);
    expect(t[1].avg).toBe(181);
    expect(spanChange(t)).toBe(1);
  });
});
