import { describe, expect, it } from "vitest";
import { shownCell, type MarkerId } from "./calendarFilters";

const day = { date: "2026-01-05", hasLogged: true, completed: true, isRest: false };
const hide = (...ids: MarkerId[]) => new Set<MarkerId>(ids);

describe("shownCell", () => {
  it("leaves a day alone with nothing hidden", () => {
    expect(shownCell(day, hide())).toBe(day);
  });
  it("hides trained days but keeps test days", () => {
    expect(shownCell(day, hide("trained"))?.completed).toBe(false);
    expect(shownCell({ ...day, outcome: "newMax" }, hide("trained"))?.completed).toBe(true);
  });
  it("shows a hidden 1RM day as a plain trained day", () => {
    const cell = shownCell({ ...day, outcome: "noImprovement" }, hide("noGain"));
    expect(cell?.outcome).toBeUndefined();
    expect(cell?.completed).toBe(true);
  });
  it("hides rest and spare days, and missed days", () => {
    const rest = { ...day, hasLogged: false, completed: false, isRest: true, mark: "flex" as const };
    expect(shownCell(rest, hide("rest"))).toMatchObject({ isRest: false, mark: undefined });
    expect(shownCell({ ...rest, isRest: false, mark: "missed" }, hide("missed"))?.mark).toBeUndefined();
  });
});
