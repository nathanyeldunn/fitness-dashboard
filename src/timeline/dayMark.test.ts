import { describe, expect, it } from "vitest";
import type { CalendarCell } from "../lib/db/calendarCells";
import { stripMark } from "./dayMark";

const cell = (extra: Partial<CalendarCell>): CalendarCell => ({ date: "2026-12-16", hasLogged: false, completed: false, isRest: false, ...extra });

describe("stripMark", () => {
  it("shows a 1RM result over a plain trained day", () => {
    expect(stripMark(cell({ completed: true, hasLogged: true, outcome: "newMax" }))).toBe("newMax");
    expect(stripMark(cell({ completed: true, hasLogged: true, outcome: "noImprovement" }))).toBe("noGain");
  });
  it("separates finished, started and test days", () => {
    expect(stripMark(cell({ completed: true, hasLogged: true }))).toBe("done");
    expect(stripMark(cell({ hasLogged: true }))).toBe("started");
    expect(stripMark(cell({ hasLogged: true, outcome: "untested" }))).toBe("test");
  });
  it("treats a spare day as rest, and marks misses", () => {
    expect(stripMark(cell({ mark: "flex" }))).toBe("rest");
    expect(stripMark(cell({ mark: "missed" }))).toBe("missed");
    expect(stripMark(undefined)).toBe("none");
  });
});
