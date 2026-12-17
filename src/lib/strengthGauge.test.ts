import { describe, expect, it } from "vitest";
import { gaugeLabel, gaugeScore, sessionsPerWeek, trainedLevel } from "./strengthGauge";

describe("strength gauge", () => {
  it("maps the DOTS band edges and caps at 100", () => {
    expect([0, 200, 300, 325, 500, 700].map(gaugeScore)).toEqual([0, 40, 70, 75, 100, 100]);
    expect(gaugeLabel(312)).toBe("Advanced");
  });
  it("averages training days a week, counting a day once per muscle", () => {
    const tag = { primary: "chest", secondary: "triceps" } as const;
    const map = sessionsPerWeek(
      [
        { tag, dates: ["2026-01-01", "2026-12-01", "2026-12-03"] },
        { tag, dates: ["2026-12-01", "2026-12-08", "2026-12-10"] },
      ],
      "2026-11-30",
    );
    expect(map.get("chest")).toBe(1);
    expect([2, 1, 0.75].map(trainedLevel)).toEqual(["heavy", "moderate", "light"]);
  });
});
