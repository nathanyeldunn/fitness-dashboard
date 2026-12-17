import type { CalendarCell } from "../lib/db/calendarCells";

export type StripMark = "newMax" | "noGain" | "test" | "done" | "started" | "rest" | "missed" | "none";

export const MARK_LABEL: Record<StripMark, string> = {
  newMax: "new 1RM",
  noGain: "1RM test, no gain",
  test: "1RM test day",
  done: "trained",
  started: "workout started",
  rest: "rest",
  missed: "missed",
  none: "",
};

/** The one mark a day gets in the week strip; same precedence as the Calendar grid. */
export function stripMark(cell: CalendarCell | undefined): StripMark {
  if (!cell) return "none";
  if (cell.outcome === "newMax") return "newMax";
  if (cell.outcome === "noImprovement") return "noGain";
  if (cell.outcome === "untested") return "test";
  if (cell.completed) return "done";
  if (cell.hasLogged) return "started";
  if (cell.isRest || cell.mark === "flex") return "rest";
  return cell.mark === "missed" ? "missed" : "none";
}
