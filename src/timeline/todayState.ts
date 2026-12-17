import { todayISO } from "../lib/dateUtils";

/**
 * Which day the timeline shows and which sections are open. Kept outside React
 * so both survive a detour into a detail view and back.
 */
export const todayState: { date: string | null; open: Set<string> } = { date: null, open: new Set() };

export const shownDate = () => todayState.date ?? todayISO();

export function resetTodayDate(): void {
  todayState.date = null;
}
