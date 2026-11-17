import { describe, expect, it } from "vitest";
import {
  defaultMethodFor,
  parsePrescribedLoad,
  parsePrescribedRpe,
  parseRepRange,
  roundToIncrement,
  suggestNext,
  toHistorySession,
  type HistorySession,
  type Prescription,
} from "./progression";

const session = (date: string, sets: [number, number, number | null][]): HistorySession => ({
  date,
  sets: sets.map(([weight, reps, rpe]) => ({ weight, reps, rpe })),
});

const rx = (repsText: string | null, rpeText: string | null, loadText: string | null = null): Prescription => ({
  repsText,
  rpeText,
  loadText,
});

describe("RPE-based", () => {
  it("100 x 8 @ RPE 8, target 8 @ RPE 9 -> 102.5", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("2026-11-10", [[100, 8, 8]])],
      prescription: rx("8", "9"),
      increment: 2.5,
    });
    expect(s.weight).toBe(102.5);
    expect(s.reps).toBe(8);
    expect(s.rpe).toBe(9);
    expect(s.source).toBe("history");
    expect(s.derivation.length).toBeGreaterThan(0);
  });

  it("uses the heaviest set, so back-offs don't drag it down", () => {
    const withBackoffs = suggestNext({
      method: "rpe",
      history: [session("d", [[225, 2, 7], [185, 6, 8], [185, 6, 8]])],
      prescription: rx("2", "7"),
      increment: 5,
    });
    const topOnly = suggestNext({
      method: "rpe",
      history: [session("d", [[225, 2, 7]])],
      prescription: rx("2", "7"),
      increment: 5,
    });
    expect(withBackoffs.weight).toBe(topOnly.weight);
    expect(withBackoffs.weight).toBe(225);
  });

  it("with straight sets at one weight, the final (RPE 9) set drives the estimate", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("d", [[100, 8, 8], [100, 8, 8.5], [100, 8, 9]])],
      prescription: rx("8", "9"),
      increment: 2.5,
    });
    // 100x8@9 -> e1RM 130, target 8@9 -> 100
    expect(s.weight).toBe(100);
  });

  it("averages e1RM over the last 3 sessions", () => {
    const s = suggestNext({
      method: "rpe",
      history: [
        session("3", [[100, 8, 8]]),
        session("2", [[95, 8, 8]]),
        session("1", [[90, 8, 8]]),
        session("0", [[10, 8, 8]]), // older than 3 sessions, ignored
      ],
      prescription: rx("8", "8"),
      increment: 0.5,
    });
    expect(s.weight).toBe(95);
  });

  it("treats a missing RPE as the prescribed RPE and flags it", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("2026-11-10", [[100, 8, null]])],
      prescription: rx("8", "8"),
      increment: 2.5,
    });
    expect(s.weight).toBe(100);
    expect(s.flags.join(" ")).toMatch(/no RPE/i);
  });

  it("caps a >5% jump", () => {
    // 100 x 5 @ RPE 6 -> e1RM 130; target 5 @ RPE 10 -> ~111 raw, capped to 105.
    const s = suggestNext({
      method: "rpe",
      history: [session("d", [[100, 5, 6]])],
      prescription: rx("5", "10"),
      increment: 2.5,
    });
    expect(s.weight).toBe(105);
    expect(s.derivation.join(" ")).toMatch(/Capped/);
  });

  it("never lets rounding push past the cap", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("d", [[100, 5, 6]])],
      prescription: rx("5", "10"),
      increment: 10,
    });
    expect(s.weight).toBeLessThanOrEqual(105);
    expect(s.weight).toBe(100);
  });

  it("can suggest a lower load when effort ran above target", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("d", [[100, 8, 10]])],
      prescription: rx("8", "8"),
      increment: 2.5,
    });
    expect(s.weight!).toBeLessThan(100);
  });

  it("no history falls back to the plan's numeric load", () => {
    const s = suggestNext({ method: "rpe", history: [], prescription: rx("8", "8", "135") });
    expect(s).toMatchObject({ source: "plan", weight: 135, reps: 8, rpe: 8 });
  });

  it("no history and no numeric plan load gives no weight", () => {
    const s = suggestNext({ method: "rpe", history: [], prescription: rx("8", "8", "RPE-based") });
    expect(s.weight).toBeNull();
  });

  it("no RPE anywhere falls back to the plan", () => {
    const s = suggestNext({
      method: "rpe",
      history: [session("d", [[100, 8, null]])],
      prescription: rx("8", null, "95"),
    });
    expect(s).toMatchObject({ source: "plan", weight: 95 });
  });

  it("rounds to the configured increment", () => {
    expect(roundToIncrement(102.56, 2.5)).toBe(102.5);
    expect(roundToIncrement(102.56, 5)).toBe(105);
    expect(roundToIncrement(101.2, 5)).toBe(100);
    expect(roundToIncrement(58.6, 5)).toBe(60);
  });
});

describe("double progression", () => {
  const range = rx("8-12", "8");

  it("all sets at the top and RPE ok -> add increment, reset to bottom of range", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, 8], [60, 12, 8]])],
      prescription: range,
      increment: 5,
    });
    expect(s).toMatchObject({ weight: 65, reps: 8 });
  });

  it("a set below the top -> same weight, at least +1 rep over the weakest set", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, 8], [60, 10, 8]])],
      prescription: range,
      increment: 5,
    });
    expect(s).toMatchObject({ weight: 60, reps: 11 });
  });

  it("final set RPE above prescribed -> repeat weight and reps (lat pulldown case)", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, 8], [60, 12, 9]])],
      prescription: range,
      increment: 5,
    });
    expect(s).toMatchObject({ weight: 60, reps: 12 });
  });

  it("gates on the final set's RPE, not the first", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, 9], [60, 12, 8]])],
      prescription: range,
      increment: 5,
    });
    expect(s.weight).toBe(65);
  });

  it("missing final-set RPE is treated as prescribed and flagged", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, null], [60, 12, null]])],
      prescription: range,
      increment: 5,
    });
    expect(s.weight).toBe(65);
    expect(s.flags.join(" ")).toMatch(/no RPE/i);
  });

  it("no history falls back to the plan", () => {
    const s = suggestNext({ method: "double", history: [], prescription: rx("8-12", "8", "50") });
    expect(s).toMatchObject({ source: "plan", weight: 50, reps: 8 });
  });

  it("no rep range falls back to the plan", () => {
    const s = suggestNext({
      method: "double",
      history: [session("d", [[60, 12, 8]])],
      prescription: rx("AMRAP", "8"),
    });
    expect(s.source).toBe("plan");
  });
});

describe("history filtering", () => {
  it("drops warm-ups, un-ticked sets and sets without weight or reps", () => {
    const s = toHistorySession("d", [
      { setNumber: 1, weight: "45", reps: "10", rpe: null, setRole: "warmup", completed: true },
      { setNumber: 2, weight: "100", reps: "8", rpe: "8", setRole: "working", completed: true },
      { setNumber: 3, weight: "100", reps: "8", rpe: "9", setRole: "working", completed: false },
      { setNumber: 4, weight: "", reps: "8", rpe: "9", setRole: "working", completed: true },
      { setNumber: 5, weight: "100", reps: "7", rpe: "9" }, // older record: no role/completed
    ]);
    expect(s?.sets).toEqual([
      { weight: 100, reps: 8, rpe: 8 },
      { weight: 100, reps: 7, rpe: 9 },
    ]);
  });

  it("a session with no usable sets is null", () => {
    expect(toHistorySession("d", [{ setNumber: 1, weight: "45", reps: "10", rpe: null, setRole: "warmup" }])).toBeNull();
  });
});

describe("parsing and defaults", () => {
  it("parses rep ranges, RPE and load text", () => {
    expect(parseRepRange("8-12")).toEqual({ low: 8, high: 12 });
    expect(parseRepRange("6")).toEqual({ low: 6, high: 6 });
    expect(parseRepRange("AMRAP")).toBeNull();
    expect(parsePrescribedRpe("8-9")).toBe(8.5);
    expect(parsePrescribedRpe("RPE")).toBeNull();
    expect(parsePrescribedLoad("135 lbs")).toBe(135);
    expect(parsePrescribedLoad("60-70%")).toBeNull();
  });

  it("defaults to RPE-based for barbell/dumbbell compounds, double otherwise", () => {
    expect(defaultMethodFor("Barbell Bench Press", "5")).toBe("rpe");
    expect(defaultMethodFor("Dumbbell Row", "8-10")).toBe("rpe");
    expect(defaultMethodFor("Single-Arm Lat Pulldown", "10-12")).toBe("double");
    expect(defaultMethodFor("Cable Fly", "12")).toBe("double");
    expect(defaultMethodFor("Back Squat", "12-15")).toBe("double");
  });
});
