import type { CalendarCell } from "./db/calendarCells";

/** The calendar's marker types, in the order of its key. */
export const MARKERS = [
  { id: "trained", label: "Trained" },
  { id: "newMax", label: "New 1RM" },
  { id: "noGain", label: "No gain" },
  { id: "rest", label: "Rest" },
  { id: "today", label: "Today" },
  { id: "missed", label: "Missed" },
  { id: "short", label: "Short week" },
  { id: "under", label: "Under 4" },
] as const;

export type MarkerId = (typeof MARKERS)[number]["id"];

const KEY = "fitness-dashboard:hiddenMarkers";

export function loadHiddenMarkers(): Set<MarkerId> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(MARKERS.map((m) => m.id).filter((id) => Array.isArray(saved) && saved.includes(id)));
  } catch {
    return new Set();
  }
}

export function saveHiddenMarkers(hidden: ReadonlySet<MarkerId>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...hidden]));
  } catch {
    // Storage unavailable; the choice lasts until reload.
  }
}

/** A day as it should be drawn with some markers switched off. Display only. */
export function shownCell(cell: CalendarCell | undefined, hidden?: ReadonlySet<MarkerId>): CalendarCell | undefined {
  if (!cell || !hidden || hidden.size === 0) return cell;
  const out = { ...cell };
  if (out.outcome === "newMax" && hidden.has("newMax")) out.outcome = undefined;
  if (out.outcome === "noImprovement" && hidden.has("noGain")) out.outcome = undefined;
  // A test day keeps its trophy; only plain training days are hidden by "Trained".
  if (hidden.has("trained") && !out.outcome) {
    out.hasLogged = false;
    out.completed = false;
  }
  if (hidden.has("rest")) {
    out.isRest = false;
    if (out.mark === "flex") out.mark = undefined;
  }
  if (hidden.has("missed") && out.mark === "missed") out.mark = undefined;
  return out;
}
