import type { HomePageId } from "../components/home/pages";

/** The five main tabs. Ids match the Home widget pages, so saved layouts carry over. */
export type SectionId = HomePageId;

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "status", label: "Today" },
  { id: "training", label: "Training" },
  { id: "nutrition", label: "Nutrition" },
  { id: "strength", label: "Strength" },
  { id: "body", label: "Body" },
];

const SCREENS: Record<SectionId, string[]> = {
  status: ["daily-status"],
  training: ["today-workout", "calendar", "weekly-training", "weekly-volume"],
  nutrition: ["protein", "water", "supplements", "micronutrients"],
  strength: ["one-rep-max", "club", "strength-score", "streak", "body-map"],
  body: ["bodyweight", "recovery", "trends"],
};

/** Which tab a full-page view belongs to. */
export function sectionForScreen(screenId: string): SectionId {
  return SECTIONS.find((s) => SCREENS[s.id].includes(screenId))?.id ?? "status";
}
