import { todayISO } from "../lib/dateUtils";

/** The day the Nutrition tab is showing, and a card to scroll to when arriving from a link. */
export const nutritionView: { date: string; focus: "water" | "supplements" | null } = { date: todayISO(), focus: null };
