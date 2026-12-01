import { describe, expect, it } from "vitest";
import { findPersonalRecords, proteinStreak, trainingWeekStreak } from "./streaks";

const m = (o: Record<string, number>) => new Map(Object.entries(o));

describe("proteinStreak", () => {
  it("counts today once the goal is hit", () => {
    const r = proteinStreak(m({ "2026-11-17": 180, "2026-11-18": 175, "2026-11-19": 172 }), 170, "2026-11-19");
    expect(r).toEqual({ current: 3, best: 3 });
  });
  it("keeps yesterday's run while today is still short", () => {
    const r = proteinStreak(m({ "2026-11-17": 180, "2026-11-18": 175, "2026-11-19": 40 }), 170, "2026-11-19");
    expect(r.current).toBe(2);
  });
  it("breaks on an unlogged or short day and remembers the best run", () => {
    const r = proteinStreak(m({ "2026-11-10": 180, "2026-11-11": 180, "2026-11-12": 180, "2026-11-14": 180, "2026-11-19": 180 }), 170, "2026-11-19");
    expect(r).toEqual({ current: 1, best: 3 });
  });
  it("is zero when yesterday and today both missed", () => {
    expect(proteinStreak(m({ "2026-11-15": 180 }), 170, "2026-11-19").current).toBe(0);
  });
});

describe("trainingWeekStreak", () => {
  it("counts completed weeks before a current week that has not hit the target yet", () => {
    const r = trainingWeekStreak(m({ "2026-11-01": 4, "2026-11-08": 5, "2026-11-15": 2 }), 4, "2026-11-15");
    expect(r.current).toBe(2);
  });
  it("includes the current week once it hits the target", () => {
    const r = trainingWeekStreak(m({ "2026-11-08": 5, "2026-11-15": 4 }), 4, "2026-11-15");
    expect(r).toEqual({ current: 2, best: 2 });
  });
  it("tracks the best run across a gap", () => {
    const r = trainingWeekStreak(m({ "2026-10-04": 4, "2026-10-11": 4, "2026-10-18": 4, "2026-11-08": 4 }), 4, "2026-11-15");
    expect(r).toEqual({ current: 1, best: 3 });
  });
});

describe("findPersonalRecords", () => {
  const sess = (date: string, weight: number, reps: number, e: number) => ({ date, estimated1RM: e, sets: [{ weight, reps, role: "working" }] });
  it("flags sessions that beat all earlier e1RMs, skipping the baseline", () => {
    const prs = findPersonalRecords([
      { name: "Deadlift", setType: "weightReps", sessions: [sess("2026-11-17", 405, 3, 445), sess("2026-11-10", 400, 3, 435), sess("2026-11-03", 390, 3, 429), sess("2026-11-06", 380, 3, 418)] },
    ]);
    expect(prs.map((p) => p.date)).toEqual(["2026-11-17", "2026-11-10"]);
    expect(prs[0]).toMatchObject({ weight: 405, reps: 3, previous: 435 });
  });
  it("ignores timed exercises", () => {
    expect(findPersonalRecords([{ name: "Plank", setType: "timed", sessions: [sess("2026-11-01", 0, 60, 1), sess("2026-11-08", 0, 70, 2)] }])).toEqual([]);
  });
});

describe("trainingWeekStreak with per-week thresholds", () => {
  it("judges each week against its own number", () => {
    const counts = new Map([["2026-11-01", 3], ["2026-11-08", 4]]);
    const r = trainingWeekStreak(counts, (w) => (w === "2026-11-01" ? 3 : 4), "2026-11-08");
    expect(r).toEqual({ current: 2, best: 2 });
  });
});
