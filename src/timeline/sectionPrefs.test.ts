import { describe, expect, it } from "vitest";
import { move, parsePrefs, SECTION_IDS } from "./sectionPrefs";

describe("parsePrefs", () => {
  it("defaults to everything shown and closed", () => {
    expect(parsePrefs(null)).toEqual({ order: [...SECTION_IDS], hidden: [], open: [] });
    expect(parsePrefs("not json").order).toEqual([...SECTION_IDS]);
  });
  it("keeps the saved order, ignores unknown ids and appends new ones", () => {
    const p = parsePrefs(JSON.stringify({ order: ["body", "nope", "sleep"], hidden: ["meals"] }));
    expect(p.order).toEqual(["body", "sleep", "status", "workout", "meals"]);
    expect(p.hidden).toEqual(["meals"]);
  });
});

describe("move", () => {
  it("swaps with the neighbour and stops at the ends", () => {
    expect(move(["status", "sleep"], "sleep", -1)).toEqual(["sleep", "status"]);
    expect(move(["status", "sleep"], "status", -1)).toEqual(["status", "sleep"]);
  });
});
