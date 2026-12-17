import { describe, expect, it } from "vitest";
import { laggingGroup, trainedShare } from "./insights";

const week = (legs: number, back: number) => ({ legs: { hardSets: legs }, back: { hardSets: back } });

describe("insights", () => {
  it("gives the share of available days trained", () => {
    expect(trainedShare(7, 9)).toBe(78);
    expect(trainedShare(0, 0)).toBeNull();
  });
  it("picks the group furthest under its usual volume", () => {
    expect(laggingGroup([week(3, 9), week(10, 10), week(10, 10)])).toBe("legs");
  });
  it("says nothing when every group is keeping up", () => {
    expect(laggingGroup([week(10, 10), week(10, 10)])).toBeNull();
  });
});
