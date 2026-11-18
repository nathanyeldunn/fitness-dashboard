import { describe, expect, it } from "vitest";
import {
  achievedMilestone,
  bestAsOf,
  currentE1RM,
  roundTo5,
  dotsScore,
  milestoneProgress,
  nextMilestone,
  platesPerSide,
  strictLiftFromName,
  weakestRelativeLift,
} from "./strength";
import { addDaysISO } from "./dateUtils";

describe("platesPerSide", () => {
  it("matches the worked examples", () => {
    expect(platesPerSide(225)).toEqual([45, 45]);
    expect(platesPerSide(275)).toEqual([45, 45, 25]);
    expect(platesPerSide(375)).toEqual([45, 45, 45, 25, 5]);
  });
  it("uses every plate size and 2.5s", () => {
    expect(platesPerSide(220)).toEqual([45, 25, 10, 5, 2.5]);
  });
  it("empty bar and below", () => {
    expect(platesPerSide(45)).toEqual([]);
    expect(platesPerSide(0)).toEqual([]);
  });
  it("rounds to nearest 5 lb", () => {
    expect(platesPerSide(227)).toEqual(platesPerSide(225));
  });
});

describe("dotsScore", () => {
  it("is in the expected range for a ~190 lb male at 905 lb", () => {
    const s = dotsScore(905, 190, "male");
    expect(s).toBeGreaterThan(268);
    expect(s).toBeLessThan(276);
  });
  it("scales linearly with total", () => {
    expect(dotsScore(1000, 180, "female")).toBeCloseTo(dotsScore(500, 180, "female") * 2, 6);
  });
});

describe("milestones", () => {
  it("before 1000", () => {
    expect(achievedMilestone(905)).toBe(0);
    expect(nextMilestone(905)).toBe(1000);
    expect(milestoneProgress(905)).toBeCloseTo(0.905);
  });
  it("after 1000 steps by 100", () => {
    expect(achievedMilestone(1000)).toBe(1000);
    expect(nextMilestone(1000)).toBe(1100);
    expect(achievedMilestone(1140)).toBe(1100);
    expect(nextMilestone(1140)).toBe(1200);
    expect(milestoneProgress(1150)).toBeCloseTo(0.5);
  });
});

describe("bestAsOf", () => {
  const pts = [
    { date: "2026-01-01", value: 300 },
    { date: "2026-10-01", value: 280 },
  ];
  it("best ever vs windowed", () => {
    expect(bestAsOf(pts, "2026-11-01", null, addDaysISO)).toBe(300);
    expect(bestAsOf(pts, "2026-11-01", 90, addDaysISO)).toBe(280);
    expect(bestAsOf(pts, "2026-06-01", 90, addDaysISO)).toBeNull();
  });
});

describe("strictLiftFromName", () => {
  it("accepts competition lifts and rejects variations", () => {
    expect(strictLiftFromName("Barbell Back Squat")).toBe("squat");
    expect(strictLiftFromName("Conventional Deadlift")).toBe("deadlift");
    expect(strictLiftFromName("Flat Bench Press")).toBe("bench");
    expect(strictLiftFromName("Romanian Deadlift")).toBeNull();
    expect(strictLiftFromName("Incline Bench Press")).toBeNull();
    expect(strictLiftFromName("Front Squat")).toBeNull();
    expect(strictLiftFromName("Overhead Press")).toBe("ohp");
  });
});

describe("weakestRelativeLift", () => {
  it("flags a lagging bench", () => {
    expect(weakestRelativeLift({ squat: 315, bench: 195, deadlift: 405, ohp: 130 })).toBe("bench");
  });
  it("null when balanced or too little data", () => {
    expect(weakestRelativeLift({ squat: 325, bench: 250, deadlift: 390, ohp: 163 })).toBeNull();
    expect(weakestRelativeLift({ squat: 300, bench: 200 })).toBeNull();
  });
});

describe("currentE1RM", () => {
  const deadlift = [
    { date: "2026-02-01", value: 405 },
    { date: "2026-08-10", value: 340 },
    { date: "2026-08-24", value: 350 },
  ];
  it("anchors to the last session, so an old peak and a long break both behave", () => {
    expect(currentE1RM(deadlift, "2026-11-18", addDaysISO)).toBe(350);
  });
  it("includes the peak when it was inside the window", () => {
    expect(currentE1RM(deadlift, "2026-02-10", addDaysISO)).toBe(405);
  });
  it("null with no data on or before the date", () => {
    expect(currentE1RM(deadlift, "2026-01-01", addDaysISO)).toBeNull();
  });
});

describe("roundTo5", () => {
  it("rounds to nearest 5", () => {
    expect(roundTo5(314)).toBe(315);
    expect(roundTo5(302.4)).toBe(300);
  });
});
