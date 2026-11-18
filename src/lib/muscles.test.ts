import { describe, expect, it } from "vitest";
import { addDaysISO } from "./dateUtils";
import { progressSeries, computeSubProgress, exerciseProgressPct, groupProgress, overallAverage, standing, suggestMuscles } from "./muscles";

const T = "2026-11-18";

describe("suggestMuscles", () => {
  it("handles the examples", () => {
    expect(suggestMuscles("Romanian Deadlift")).toEqual({ primary: "hamstrings", secondary: "glutes" });
    expect(suggestMuscles("Standing Calf Raise")).toEqual({ primary: "calves", secondary: null });
    expect(suggestMuscles("Lying Leg Curl")?.primary).toBe("hamstrings");
    expect(suggestMuscles("Barbell Bench Press")?.primary).toBe("chest");
    expect(suggestMuscles("Cable Triceps Pushdown")?.primary).toBe("triceps");
    expect(suggestMuscles("Face Pull")?.primary).toBe("rearDelts");
    expect(suggestMuscles("Dumbbell Curl")?.primary).toBe("biceps");
    expect(suggestMuscles("Mystery Move")).toBeNull();
  });
});

describe("exerciseProgressPct", () => {
  it("compares early vs late sessions in the window", () => {
    const s = [
      { date: "2026-09-01", value: 100 },
      { date: "2026-09-15", value: 100 },
      { date: "2026-11-01", value: 110 },
      { date: "2026-11-10", value: 110 },
    ];
    expect(exerciseProgressPct(s, T, addDaysISO)).toBeCloseTo(10);
  });
  it("needs 2+ sessions at least 14 days apart", () => {
    expect(exerciseProgressPct([{ date: "2026-11-01", value: 100 }], T, addDaysISO)).toBeNull();
    expect(
      exerciseProgressPct([{ date: "2026-11-01", value: 100 }, { date: "2026-11-05", value: 120 }], T, addDaysISO),
    ).toBeNull();
  });
  it("ignores sessions older than 12 weeks", () => {
    const s = [{ date: "2026-01-01", value: 50 }, { date: "2026-10-01", value: 100 }, { date: "2026-11-10", value: 105 }];
    expect(exerciseProgressPct(s, T, addDaysISO)).toBeCloseTo(5);
  });
});

describe("computeSubProgress", () => {
  const up = (pct: number) => [
    { date: "2026-09-10", value: 100 },
    { date: "2026-11-10", value: 100 + pct },
  ];
  it("weights secondary at half and rolls up groups", () => {
    const sub = computeSubProgress(
      [
        { key: "bench", name: "Bench", tag: { primary: "chest", secondary: "triceps" }, sessions: up(10) },
        { key: "push", name: "Pushdown", tag: { primary: "triceps", secondary: null }, sessions: up(4) },
      ],
      T,
      addDaysISO,
    );
    expect(sub.chest?.pct).toBeCloseTo(10);
    // triceps: (4*1 + 10*0.5) / 1.5 = 6
    expect(sub.triceps?.pct).toBeCloseTo(6);
    expect(sub.lats).toBeNull();
    expect(groupProgress(sub).arms).toBeCloseTo(6);
    expect(groupProgress(sub).legs).toBeNull();
    expect(overallAverage(sub)).toBeCloseTo(8);
  });
});

describe("standing", () => {
  it("classifies against the average", () => {
    expect(standing(10, 7)).toBe("ahead");
    expect(standing(4, 7)).toBe("lagging");
    expect(standing(8, 7)).toBe("even");
    expect(standing(null, 7)).toBe("none");
  });
});

describe("progressSeries", () => {
  const sess = (o: Partial<{ strengthIndex: number | null; estimated1RM: number | null; bestReps: number | null; bestHold: number | null }>, date = "2026-11-01") => ({
    date, strengthIndex: null, estimated1RM: null, bestReps: null, bestHold: null, ...o,
  });
  it("timed uses longest hold", () => {
    expect(progressSeries("timed", [sess({ bestHold: 45 }), sess({ bestHold: 60 }, "2026-11-08")]).map((p) => p.value)).toEqual([45, 60]);
  });
  it("bodyweight reps fall back to best reps", () => {
    expect(progressSeries("weightReps", [sess({ bestReps: 8 }), sess({ bestReps: 10 }, "2026-11-08")]).map((p) => p.value)).toEqual([8, 10]);
  });
  it("never mixes reps and e1RM", () => {
    const out = progressSeries("weightReps", [sess({ bestReps: 10 }), sess({ estimated1RM: 60, bestReps: 5 }, "2026-11-08")]);
    expect(out.map((p) => p.value)).toEqual([60]);
  });
  it("skips assisted", () => {
    expect(progressSeries("assisted", [sess({ bestReps: 10 })])).toEqual([]);
  });
});

describe("provisional vs established", () => {
  const mk = (n: number, end: number) =>
    Array.from({ length: n }, (_, i) => ({ date: `2026-${i < n / 2 ? "09-2" : "11-0"}${i % 9}`, value: i < n / 2 ? 100 : end }));
  it("is provisional with fewer than 4 sessions", () => {
    const sub = computeSubProgress([{ key: "a", name: "A", tag: { primary: "chest", secondary: null }, sessions: mk(2, 110) }], T, addDaysISO);
    expect(sub.chest?.provisional).toBe(true);
  });
  it("established exercises override provisional ones", () => {
    const sub = computeSubProgress(
      [
        { key: "a", name: "A", tag: { primary: "chest", secondary: null }, sessions: mk(4, 110) },
        { key: "b", name: "B", tag: { primary: "chest", secondary: null }, sessions: mk(2, 150) },
      ],
      T,
      addDaysISO,
    );
    expect(sub.chest?.provisional).toBe(false);
    expect(sub.chest?.pct).toBeCloseTo(10);
    expect(sub.chest?.contributions).toHaveLength(1);
  });
});
