import { describe, expect, it } from "vitest";
import type { PerformedSetRecord } from "../lib/db/schema";
import { parseSetCount, setProgress } from "./workoutProgress";

const set = (exerciseId: string, setNumber: number, extra: Partial<PerformedSetRecord> = {}) =>
  ({ id: `${exerciseId}-${setNumber}`, exerciseId, setNumber, weight: "100", reps: "5", ...extra }) as PerformedSetRecord;

describe("parseSetCount", () => {
  it("reads the first number, defaulting to 1", () => {
    expect(parseSetCount("2-3")).toBe(2);
    expect(parseSetCount(null)).toBe(1);
  });
});

describe("setProgress", () => {
  const exercises = [{ id: "a", workingSets: "3" }, { id: "b", workingSets: "2" }];

  it("counts completed sets against planned, ignoring warm-ups and unticked sets", () => {
    const sets = [set("a", 1, { setRole: "warmup", completed: true }), set("a", 2, { completed: true }), set("a", 3, { completed: false }), set("b", 1)];
    expect(setProgress(exercises, sets)).toEqual({ done: 2, total: 5 });
  });

  it("grows the total when extra sets are added", () => {
    const sets = [1, 2, 3].map((n) => set("b", n, { completed: true }));
    expect(setProgress(exercises, sets)).toEqual({ done: 3, total: 6 });
  });
});
