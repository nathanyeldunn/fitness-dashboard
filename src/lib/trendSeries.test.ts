import { describe, expect, it } from "vitest";
import { indexToPercentChange, lastDays } from "./trendSeries";

const p = (date: string, value: number) => ({ date, value });

describe("lastDays", () => {
  it("keeps the inclusive window ending today", () => {
    const pts = [p("2026-11-01", 1), p("2026-11-13", 2), p("2026-11-19", 3), p("2026-11-20", 4)];
    expect(lastDays(pts, "2026-11-19", 7).map((x) => x.date)).toEqual(["2026-11-13", "2026-11-19"]);
  });
});

describe("indexToPercentChange", () => {
  it("indexes to the first value", () => {
    expect(indexToPercentChange([p("a", 200), p("b", 210)])).toEqual([p("a", 0), p("b", 5)]);
  });
  it("handles empty and zero baselines", () => {
    expect(indexToPercentChange([])).toEqual([]);
    expect(indexToPercentChange([p("a", 0), p("b", 5)]).map((x) => x.value)).toEqual([0, 0]);
  });
});
