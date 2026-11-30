import { describe, expect, it } from "vitest";
import { planRestart, type QueueItem } from "./planRestart";

const queue: QueueItem[] = [
  { id: "a", status: "completed" },
  { id: "b", status: "completed" },
  { id: "c", status: "skipped" },
  { id: "d", status: "scheduled" },
  { id: "e", status: "scheduled" },
];

describe("planRestart", () => {
  it("going back reopens completed and skipped days from the target on", () => {
    expect(planRestart(queue, "b")).toEqual({ skip: [], requeue: ["c"], archive: ["b"] });
  });

  it("going forward skips unfinished days before the target and keeps completed ones", () => {
    expect(planRestart(queue, "e")).toEqual({ skip: ["d"], requeue: [], archive: [] });
  });

  it("changes nothing for an unknown day", () => {
    expect(planRestart(queue, "zz")).toEqual({ skip: [], requeue: [], archive: [] });
  });
});
