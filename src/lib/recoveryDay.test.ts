import { describe, expect, it } from "vitest";
import { mean, recoveryScore } from "./recoveryDay";

const part = (minutes: number, adopted = true) => ({ minutes, goalMinutes: 20, adopted });

describe("recoveryScore", () => {
  it("weighs sleep 60, cardio 20, sauna 20", () => {
    expect(recoveryScore(80, part(20), part(10))).toBe(78);
  });
  it("caps minutes at the goal", () => {
    expect(recoveryScore(100, part(90), part(20))).toBe(100);
  });
  it("drops parts never logged and rescales", () => {
    expect(recoveryScore(80, part(0, false), part(0, false))).toBe(80);
    expect(recoveryScore(80, part(20), part(0, false))).toBe(85);
  });
  it("counts an adopted part as zero on a day without it", () => {
    expect(recoveryScore(100, part(0), part(0))).toBe(60);
  });
  it("has no score without a night", () => {
    expect(recoveryScore(null, part(20), part(20))).toBeNull();
  });
});

describe("mean", () => {
  it("skips missing days", () => {
    expect(mean([null, 60, 71])).toBe(66);
    expect(mean([null])).toBeNull();
  });
});
