import { todayISO } from "../lib/dateUtils";
import { loadPrefs } from "./sectionPrefs";

/**
 * Which day the timeline shows and which sections are open. Kept outside React
 * so both survive a detour into a detail view and back.
 */
export const todayState: { date: string | null; open: Set<string> } = {
  date: null,
  // Read in the browser only; tests import this without storage.
  open: new Set(typeof localStorage === "undefined" ? [] : loadPrefs().open),
};

export const shownDate = () => todayState.date ?? todayISO();

export function resetTodayDate(): void {
  todayState.date = null;
}
