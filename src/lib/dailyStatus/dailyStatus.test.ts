import { describe, expect, it } from "vitest";
import { bodyProgress, interpolate, stabilityScore } from "./body";
import { computeDailyStatus } from "./compute";
import { nutritionScore } from "./nutrition";
import { modalityScore, recoveryScore } from "./recovery";
import { durationScore, sleepScore } from "./sleep";
import { progressScore, strengthScore } from "./strength";
import { sessionsScore, trainingScore, volumeScore } from "./training";
import type { BodyInput, DailyStatusInputs } from "./types";
import { sleepDurationMin } from "../db/sleep";
import { modeAsOf } from "../db/bodyGoal";
import { behindPace, nextAction } from "./nextAction";
import { deficitPercent, measuredMaintenance, proteinHint, resolveMaintenance, targetCalories } from "../calorieTarget";

const near = (a: number | null, b: number, d = 0.01) => expect(a).toBeCloseTo(b, -Math.log10(d));

/** A day where every component scores 100. */
function perfect(): DailyStatusInputs {
  const full = { adopted: true, minutesByDay: [30, 30, 30, 30, 30, 30, 30], daysGoal: 5 };
  return {
    sleep: { durationMin: 480, rested: 10, targetMinH: 7.5, targetMaxH: 9 },
    nutrition: { protein: 180, proteinGoal: 175, isToday: false, hourDecimal: 12 },
    training: { done: 6, goal: 5, anyWorkoutEver: true, hardSetsLast7: 60, priorHardSets: [60, 60, 60] },
    recovery: { cardio: { ...full, minutesGoal: 10 }, sauna: { ...full, minutesGoal: 20 } },
    strength: { fullTotal: 1000, fullTotal30dAgo: 990, dotsNow: 260, dots30dAgo: 255 },
    consistency: { anyFoodEver: true, daysWithFood: 7, weighIns: 5, body: { score: 100, source: "mode", flags: [] } },
  };
}

describe("sleep", () => {
  it("duration boundaries", () => {
    expect(durationScore(4)).toBe(0);
    expect(durationScore(3)).toBe(0);
    expect(durationScore(7.5)).toBe(100);
    expect(durationScore(9)).toBe(100);
    expect(durationScore(12)).toBe(0);
    expect(durationScore(13)).toBe(0);
    near(durationScore(7), 85.71);
    near(durationScore(6), 57.14);
    near(durationScore(10.5), 50);
  });
  it("combines duration and rested 70/30", () => {
    near(sleepScore({ durationMin: 462, rested: 8, targetMinH: 7.5, targetMaxH: 9 }).score, 94);
    near(sleepScore({ durationMin: 360, rested: 9, targetMinH: 7.5, targetMaxH: 9 }).score, 67, 1);
    near(sleepScore({ durationMin: 300, rested: 3, targetMinH: 7.5, targetMaxH: 9 }).score, 29, 1);
  });
  it("blank rested uses duration alone and flags it", () => {
    const r = sleepScore({ durationMin: 360, rested: null, targetMinH: 7.5, targetMaxH: 9 });
    near(r.score, 57.14);
    expect(r.flags).toContain("No rested rating");
  });
  it("handles a night that crosses midnight", () => {
    expect(sleepDurationMin("23:00", "07:00")).toBe(480);
    expect(sleepDurationMin("01:00", "08:30")).toBe(450);
    expect(sleepDurationMin("22:00", "22:00")).toBe(24 * 60);
    expect(sleepDurationMin("nope", "07:00")).toBeNull();
  });
});

describe("nutrition", () => {
  it("past day: protein / goal, capped, missing when nothing logged", () => {
    near(nutritionScore({ protein: 87.5, proteinGoal: 175, isToday: false, hourDecimal: 12 }).score, 50);
    expect(nutritionScore({ protein: 300, proteinGoal: 175, isToday: false, hourDecimal: 12 }).score).toBe(100);
    expect(nutritionScore({ protein: null, proteinGoal: 175, isToday: false, hourDecimal: 12 }).score).toBeNull();
  });
  it("9 AM at 62 g is provisional and on pace", () => {
    const r = nutritionScore({ protein: 62, proteinGoal: 175, isToday: true, hourDecimal: 9 });
    expect(r.provisional).toBe(true);
    expect(r.score).toBe(100);
  });
  it("same low protein: provisional at 20:59, final at 21:01", () => {
    const early = nutritionScore({ protein: 60, proteinGoal: 175, isToday: true, hourDecimal: 20.98 });
    const late = nutritionScore({ protein: 60, proteinGoal: 175, isToday: true, hourDecimal: 21.02 });
    expect(early.provisional).toBe(true);
    expect(late.provisional).toBe(false);
    near(late.score, 34.29);
  });
  it("today with nothing logged: provisional 0 flagged; after 21:00 missing", () => {
    const r = nutritionScore({ protein: null, proteinGoal: 175, isToday: true, hourDecimal: 10 });
    expect(r).toMatchObject({ score: 0, provisional: true });
    expect(r.flags).toContain("Nothing logged yet");
    expect(nutritionScore({ protein: null, proteinGoal: 175, isToday: true, hourDecimal: 22 }).score).toBeNull();
  });
});

describe("training", () => {
  it("sessions score for goals 4, 5, 6", () => {
    expect(sessionsScore(0, 5)).toBe(0);
    expect(sessionsScore(3, 5)).toBe(60);
    expect(sessionsScore(4, 5)).toBe(80);
    expect(sessionsScore(5, 5)).toBe(100);
    expect(sessionsScore(5, 6)).toBe(90);
    expect(sessionsScore(7, 6)).toBe(100);
    expect(sessionsScore(4, 4)).toBe(100);
    expect(sessionsScore(2, 4)).toBe(40);
  });
  it("volume: normal, deload, spike, thin history", () => {
    expect(volumeScore(60, [60, 60, 60])?.score).toBe(100);
    near(volumeScore(30, [60, 60, 60])!.score, 20);
    expect(volumeScore(10, [60, 60, 60])?.score).toBe(0);
    expect(volumeScore(100, [60, 60, 60])).toEqual({ score: 85, flags: ["Volume spike"] });
    expect(volumeScore(60, [60, 0, 0])).toBeNull();
  });
  it("missing before any workout; sessions alone when volume lacks history", () => {
    expect(trainingScore({ done: 0, goal: 5, anyWorkoutEver: false, hardSetsLast7: 0, priorHardSets: [] }).score).toBeNull();
    expect(trainingScore({ done: 5, goal: 5, anyWorkoutEver: true, hardSetsLast7: 40, priorHardSets: [] }).score).toBe(100);
  });
});

describe("recovery", () => {
  const m = (minutesByDay: number[], adopted = true) => ({ adopted, minutesByDay, minutesGoal: 10, daysGoal: 5 });
  it("partial credit per day and caps at 100", () => {
    near(modalityScore(m([10, 10, 0, 0, 0, 0, 0]))!, 40);
    near(modalityScore(m([5, 0, 0, 0, 0, 0, 0]))!, 10);
    expect(modalityScore(m([10, 10, 10, 10, 10, 10, 10]))).toBe(100);
  });
  it("never-adopted is missing, adopted-then-skipped is 0", () => {
    expect(modalityScore(m([0, 0, 0, 0, 0, 0, 0], false))).toBeNull();
    expect(modalityScore(m([0, 0, 0, 0, 0, 0, 0], true))).toBe(0);
  });
  it("averages adopted modalities; missing only when neither is adopted", () => {
    const full = m([10, 10, 10, 10, 10, 0, 0]);
    expect(recoveryScore({ cardio: full, sauna: m([0, 0, 0, 0, 0, 0, 0], false) })).toBe(100);
    expect(recoveryScore({ cardio: full, sauna: m([0, 0, 0, 0, 0, 0, 0]) })).toBe(50);
    expect(recoveryScore({ cardio: m([], false), sauna: m([], false) })).toBeNull();
  });
});

describe("strength", () => {
  it("progress mapping", () => {
    expect(progressScore(1)).toBe(100);
    expect(progressScore(0)).toBe(75);
    expect(progressScore(-3)).toBe(0);
    expect(progressScore(-10)).toBe(0);
  });
  it("missing when a lift has no data", () => {
    expect(strengthScore({ fullTotal: null, fullTotal30dAgo: null, dotsNow: null, dots30dAgo: null })).toBeNull();
  });
  it("no 30-day baseline: club progress alone", () => {
    near(strengthScore({ fullTotal: 860, fullTotal30dAgo: null, dotsNow: null, dots30dAgo: null }), 86);
  });
  it("sex null falls back to total change; DOTS used when present", () => {
    // total 870 vs 860 = +1.16% -> 100; club 87 -> 93.5
    near(strengthScore({ fullTotal: 870, fullTotal30dAgo: 860, dotsNow: null, dots30dAgo: null }), 93.5, 0.1);
    // DOTS flat -> 75; club 87 -> 81
    near(strengthScore({ fullTotal: 870, fullTotal30dAgo: 860, dotsNow: 230, dots30dAgo: 230 }), 81, 0.1);
  });
});

describe("daily status", () => {
  it("a perfect day scores 100 with no cap", () => {
    const r = computeDailyStatus(perfect());
    near(r.final, 100);
    expect(r.capped).toBe(false);
    expect(r.label).toBe("Excellent");
  });
  it("sleep under 50 with everything else perfect is capped at 70", () => {
    const i = perfect();
    i.sleep = { durationMin: 240, rested: 1, targetMinH: 7.5, targetMaxH: 9 };
    const r = computeDailyStatus(i);
    expect(r.raw).toBeGreaterThan(70);
    expect(r.final).toBe(70);
    expect(r.capped).toBe(true);
    expect(r.capReasons).toEqual(["sleep"]);
  });
  it("sleep and nutrition both at 0 with the rest perfect lands at 55", () => {
    const i = perfect();
    i.sleep = { durationMin: 240, rested: 1, targetMinH: 7.5, targetMaxH: 9 };
    i.nutrition = { protein: 0, proteinGoal: 175, isToday: false, hourDecimal: 12 };
    const r = computeDailyStatus(i);
    // sleep = 0.7*0 + 0.3*10 = 3
    near(r.raw, 100 - 25 * 0.97 - 20, 0.1);
    expect(r.final).toBeLessThanOrEqual(70);
  });
  it("missing sleep never caps and weights rescale", () => {
    const i = perfect();
    i.sleep = null;
    const r = computeDailyStatus(i);
    expect(r.capped).toBe(false);
    near(r.final, 100);
    expect(r.missing).toEqual(["sleep"]);
    expect(r.presentCount).toBe(5);
  });
  it("provisional nutrition never triggers the cap", () => {
    const i = perfect();
    i.nutrition = { protein: 0, proteinGoal: 175, isToday: true, hourDecimal: 13 };
    const r = computeDailyStatus(i);
    expect(r.capReasons).toEqual([]);
    expect(r.capped).toBe(false);
  });
  it("final nutrition after 21:00 under 50 does cap", () => {
    const i = perfect();
    i.nutrition = { protein: 40, proteinGoal: 175, isToday: true, hourDecimal: 22 };
    const r = computeDailyStatus(i);
    expect(r.capReasons).toEqual(["nutrition"]);
    expect(r.final).toBe(70);
  });
  it("under half the weight present shows no score", () => {
    const i = perfect();
    i.sleep = null;
    i.nutrition = { protein: null, proteinGoal: 175, isToday: false, hourDecimal: 12 };
    i.training = { done: 0, goal: 5, anyWorkoutEver: false, hardSetsLast7: 0, priorHardSets: [] };
    const r = computeDailyStatus(i);
    expect(r.final).toBeNull();
    expect(r.raw).toBeNull();
    expect(r.missing).toEqual(["sleep", "nutrition", "training"]);
  });
  it("each single component can be missing without breaking the score", () => {
    for (const k of ["sleep", "nutrition", "training", "recovery", "strength", "consistency"] as const) {
      const i = perfect();
      if (k === "sleep") i.sleep = null;
      if (k === "nutrition") i.nutrition.protein = null;
      if (k === "training") i.training.anyWorkoutEver = false;
      if (k === "recovery") {
        i.recovery.cardio.adopted = false;
        i.recovery.sauna.adopted = false;
      }
      if (k === "strength") i.strength.fullTotal = null;
      if (k === "consistency") i.consistency.anyFoodEver = false;
      const r = computeDailyStatus(i);
      expect(r.missing).toContain(k);
      near(r.final, 100);
    }
  });
});

const body = (o: Partial<BodyInput>): BodyInput => ({
  mode: "recomp",
  avgNow: 200,
  avgWeekAgo: 200,
  avgWindowAgo: 200,
  windowDays: 28,
  strengthPct: 1,
  proteinAdherence: 1,
  sessionsPerWeek: 5,
  deficitPct: null,
  ...o,
});

describe("body progress", () => {
  it("interpolates and clamps", () => {
    expect(interpolate([[0, 0], [10, 100]], -5)).toBe(0);
    expect(interpolate([[0, 0], [10, 100]], 5)).toBe(50);
    expect(interpolate([[0, 0], [10, 100]], 20)).toBe(100);
  });
  it("stability fallback", () => {
    expect(stabilityScore(200, 201)).toBe(100);
    near(stabilityScore(200, 203.25), 50);
    expect(stabilityScore(200, 210)).toBe(0);
  });
  it("falls back to stability without a mode, and is missing with no weigh-ins", () => {
    const r = bodyProgress(body({ mode: null, avgNow: 200, avgWeekAgo: 201 }));
    expect(r).toMatchObject({ score: 100, source: "stability" });
    expect(bodyProgress(body({ mode: null, avgNow: null, avgWeekAgo: null, avgWindowAgo: null })).score).toBeNull();
  });
  it("bulk: lean gain scores full; fast gain with flat strength is capped and flagged", () => {
    // +1.5% over 4 weeks = 0.375%/wk
    expect(bodyProgress(body({ mode: "bulk", avgNow: 203, strengthPct: 2 })).score).toBe(100);
    const fat = bodyProgress(body({ mode: "bulk", avgNow: 208, strengthPct: -1 }));
    expect(fat.score).toBeLessThanOrEqual(50);
    expect(fat.flags).toContain("Gain may be mostly fat");
  });
  it("cut: 0.75%/wk loss with strength held scores full; strength collapsing is capped", () => {
    // -3% over 4 weeks = 0.75%/wk loss
    expect(bodyProgress(body({ mode: "cut", avgNow: 194, strengthPct: 0 })).score).toBe(100);
    const muscle = bodyProgress(body({ mode: "cut", avgNow: 194, strengthPct: -5 }));
    expect(muscle.score).toBe(50);
    expect(muscle.flags).toContain("Possible lean-mass loss");
  });
  it("cut: aggressive deficit is capped at 70", () => {
    const r = bodyProgress(body({ mode: "cut", avgNow: 194, strengthPct: 0, deficitPct: 22 }));
    expect(r.score).toBe(70);
    expect(r.flags).toContain("Deficit aggressive");
  });
  it("recomp in a slight deficit with protein met and strength rising scores fully, with no warning", () => {
    const r = bodyProgress(body({ avgNow: 198.5, strengthPct: 2, proteinAdherence: 1, deficitPct: 8 })); // -0.75%
    expect(r.score).toBe(100);
    expect(r.flags).toEqual([]);
  });
  it("recomp with poor protein is capped as stalled", () => {
    const r = bodyProgress(body({ proteinAdherence: 0.7 }));
    expect(r.score).toBe(60);
    expect(r.flags).toContain("Stalled, not recomp: protein");
  });
  it("recomp: big deficit with dropping strength is flagged", () => {
    const r = bodyProgress(body({ strengthPct: -3, deficitPct: 25 }));
    expect(r.score).toBe(50);
    expect(r.flags).toContain("Deficit may be costing muscle");
  });
  it("gates are skipped when their inputs are unknown", () => {
    const r = bodyProgress(body({ strengthPct: null, proteinAdherence: null, sessionsPerWeek: null }));
    expect(r.score).toBe(100);
  });
});

describe("body goal history", () => {
  const h = [
    { id: "2026-01-01", mode: "bulk" as const, percent: 10, createdAt: "" },
    { id: "2026-03-01", mode: "cut" as const, percent: -10, createdAt: "" },
  ];
  it("uses the mode in effect on each date, so a later change never rewrites earlier dates", () => {
    expect(modeAsOf(h, "2025-12-31")).toBeNull();
    expect(modeAsOf(h, "2026-02-28")?.mode).toBe("bulk");
    expect(modeAsOf(h, "2026-03-01")?.mode).toBe("cut");
    expect(modeAsOf(h, "2026-06-01")?.mode).toBe("cut");
  });
});

describe("maintenance calories", () => {
  const stats = (o: Partial<import("../calorieTarget").IntakeStats> = {}) => ({
    daysWithFood: 12,
    avgCalories: 2800,
    weighIns: 8,
    avgLast7: 180,
    avgPrior7: 180,
    ...o,
  });
  it("measured: steady weight means intake equals maintenance", () => {
    expect(measuredMaintenance(stats())).toBe(2800);
    expect(resolveMaintenance(2700, stats())).toEqual({ value: 2800, source: "Measured" });
  });
  it("measured: weight gain lowers maintenance, loss raises it (3500 kcal/lb)", () => {
    near(measuredMaintenance(stats({ avgLast7: 181 })), 2300, 1);
    near(measuredMaintenance(stats({ avgLast7: 179 })), 3300, 1);
  });
  it("falls back to the formula with too little data", () => {
    expect(resolveMaintenance(2700, stats({ daysWithFood: 9 }))).toEqual({ value: 2700, source: "Estimated" });
    expect(resolveMaintenance(2700, stats({ weighIns: 5 }))).toEqual({ value: 2700, source: "Estimated" });
    expect(resolveMaintenance(2700, stats({ avgPrior7: null }))).toEqual({ value: 2700, source: "Estimated" });
  });
  it("rejects measured values outside +/-25% of the formula", () => {
    expect(resolveMaintenance(2000, stats({ avgCalories: 2600 })).source).toBe("Estimated"); // 2600 is +30%
    expect(resolveMaintenance(2000, stats({ avgCalories: 2400 })).source).toBe("Measured"); // +20%
    expect(resolveMaintenance(4000, stats({ avgCalories: 2900 })).source).toBe("Estimated"); // -27.5%
  });
  it("without a formula, uses measured only inside a sane range", () => {
    expect(resolveMaintenance(null, stats())).toEqual({ value: 2800, source: "Measured" });
    expect(resolveMaintenance(null, stats({ avgCalories: 400 }))).toEqual({ value: null, source: null });
    expect(resolveMaintenance(null, stats({ daysWithFood: 3 }))).toEqual({ value: null, source: null });
  });
  it("applies the mode percent", () => {
    expect(targetCalories(2800, 10)).toBe(3080);
    expect(targetCalories(2800, -10)).toBe(2520);
    expect(targetCalories(2800, 0)).toBe(2800);
  });
  it("deficit percent needs 10+ logged days", () => {
    near(deficitPercent(2800, stats({ avgCalories: 2380 })), 15);
    expect(deficitPercent(2800, stats({ daysWithFood: 9 }))).toBeNull();
    expect(deficitPercent(null, stats())).toBeNull();
  });
  it("protein hint scales with bodyweight by mode", () => {
    expect(proteinHint("bulk", 180)).toEqual({ minG: 126, maxG: 180 });
    expect(proteinHint("cut", 180)).toEqual({ minG: 144, maxG: 216 });
    expect(proteinHint("recomp", 200)).toEqual({ minG: 140, maxG: 200 });
  });
});

describe("next best action", () => {
  const modality = { adopted: true, minutesByDay: [0, 0, 0, 0, 0, 0, 0], minutesGoal: 10, daysGoal: 5 };
  const ctx = (o: Partial<import("./nextAction").NextActionContext> = {}): import("./nextAction").NextActionContext => ({
    sleepLogged: true,
    hourDecimal: 12,
    protein: 100,
    proteinGoal: 175,
    workoutName: null,
    mode: null,
    weighedToday: false,
    weighInsLast7: 0,
    cardio: { ...modality, adopted: false },
    sauna: { ...modality, adopted: false },
    weekdayIndex: 1,
    waterFraction: 1,
    ...o,
  });
  it("fires rules in order", () => {
    expect(nextAction(ctx({ sleepLogged: false, workoutName: "Full Body 1" })).id).toBe("sleep");
    expect(nextAction(ctx({ hourDecimal: 15, protein: 40, workoutName: "Full Body 1" })).id).toBe("protein");
    expect(nextAction(ctx({ workoutName: "Full Body 1" }))).toMatchObject({ id: "workout", title: "Start Full Body 1" });
    expect(nextAction(ctx({ mode: "bulk" })).id).toBe("weight");
    expect(nextAction(ctx({ mode: "bulk", weighInsLast7: 3 })).id).toBe("none");
  });
  it("protein rule waits until 11 and uses pace", () => {
    expect(nextAction(ctx({ hourDecimal: 10, protein: 0 })).id).toBe("none");
    expect(nextAction(ctx({ hourDecimal: 12, protein: 60 })).id).toBe("none"); // 60 >= 0.8 * 52.5
    expect(nextAction(ctx({ hourDecimal: 15, protein: 60 })).title).toBe("115 g protein left");
  });
  it("cardio only nags once adopted and more than a day behind", () => {
    expect(behindPace({ ...modality, adopted: false }, 6)).toBe(false);
    expect(behindPace(modality, 0)).toBe(false); // expected 0.71, credit 0
    expect(behindPace(modality, 1)).toBe(true); // expected 1.43, credit 0
    expect(behindPace({ ...modality, minutesByDay: [0, 0, 0, 0, 0, 10, 10] }, 1)).toBe(false);
  });
  it("water after 15:00 under half", () => {
    expect(nextAction(ctx({ hourDecimal: 16, waterFraction: 0.3 })).id).toBe("water");
    expect(nextAction(ctx({ hourDecimal: 14, waterFraction: 0.3 })).id).toBe("none");
  });
});
