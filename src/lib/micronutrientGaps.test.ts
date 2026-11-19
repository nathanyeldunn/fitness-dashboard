import { describe, expect, it } from "vitest";
import { computeMicroGaps, gapTier } from "./micronutrientGaps";
import type { MicroRollupRow } from "./db/micronutrientRollup";
import type { MicroKey } from "./micronutrients";

function row(key: MicroKey, total: number, target: number, extra: Partial<MicroRollupRow> = {}): MicroRollupRow {
  return {
    key,
    total,
    foodTotal: total,
    supplementTotal: 0,
    knownCount: 1,
    unknownCount: 0,
    target: { target, kind: "RDA", ul: null, ulSupplementalOnly: false },
    percentOfTarget: total / target,
    ulExceeded: false,
    ...extra,
  };
}

describe("gapTier", () => {
  it("splits at 100, 75 and 50 percent", () => {
    expect(gapTier(1)).toBe("met");
    expect(gapTier(0.99)).toBe("near");
    expect(gapTier(0.75)).toBe("near");
    expect(gapTier(0.74)).toBe("low");
    expect(gapTier(0.5)).toBe("low");
    expect(gapTier(0.49)).toBe("very-low");
  });
});

describe("computeMicroGaps", () => {
  it("sorts lowest first and counts everything under 100%", () => {
    const g = computeMicroGaps([row("iron", 12, 10), row("magnesium", 38, 100), row("calcium", 71, 100)], 2);
    expect(g.rows.map((r) => r.key)).toEqual(["magnesium", "calcium", "iron"]);
    expect(g.belowCount).toBe(2);
  });
  it("keeps sodium out of the gap list and flags it over its cap", () => {
    const sodium = row("sodium", 2600, 1500, { target: { target: 1500, kind: "AI", ul: null, ulSupplementalOnly: false, cdrr: 2300 } });
    const g = computeMicroGaps([sodium, row("zinc", 5, 10)], 1);
    expect(g.rows.map((r) => r.key)).toEqual(["zinc"]);
    expect(g.belowCount).toBe(1);
    expect(g.sodium?.over).toBe(true);
  });
  it("marks lower bounds only when some foods lacked data", () => {
    const g = computeMicroGaps([row("iron", 5, 10, { unknownCount: 1 }), row("zinc", 5, 10)], 2);
    expect(g.rows.find((r) => r.key === "iron")?.lowerBound).toBe(true);
    expect(g.rows.find((r) => r.key === "zinc")?.lowerBound).toBe(false);
  });
  it("skips nutrients without a target", () => {
    expect(computeMicroGaps([row("iron", 5, 10, { target: null, percentOfTarget: null })], 1).rows).toEqual([]);
  });
});
