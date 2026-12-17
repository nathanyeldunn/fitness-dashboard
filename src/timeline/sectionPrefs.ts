/** Which of Today's sections show, in what order, and which start open. */
export const SECTION_IDS = ["status", "sleep", "workout", "meals", "body"] as const;
export type TodaySectionId = (typeof SECTION_IDS)[number];

export const SECTION_NAMES: Record<TodaySectionId, string> = { status: "Status", sleep: "Sleep", workout: "Workout", meals: "Meals", body: "Body" };

export interface SectionPrefs {
  order: TodaySectionId[];
  hidden: TodaySectionId[];
  open: TodaySectionId[];
}

const KEY = "fitness-dashboard:todaySections";

/** Reads saved preferences, dropping unknown ids and adding any section saved before it existed. */
export function parsePrefs(raw: string | null): SectionPrefs {
  let saved: Partial<Record<keyof SectionPrefs, unknown>> = {};
  try {
    saved = JSON.parse(raw ?? "") ?? {};
  } catch {
    // Nothing saved yet, or unreadable: the defaults.
  }
  const ids = (v: unknown) => (Array.isArray(v) ? SECTION_IDS.filter((id) => v.includes(id)).sort((a, b) => v.indexOf(a) - v.indexOf(b)) : []);
  const order = ids(saved.order);
  return { order: [...order, ...SECTION_IDS.filter((id) => !order.includes(id))], hidden: ids(saved.hidden), open: ids(saved.open) };
}

export function move(order: TodaySectionId[], id: TodaySectionId, delta: -1 | 1): TodaySectionId[] {
  const from = order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= order.length) return order;
  const next = [...order];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

export const loadPrefs = () => parsePrefs(localStorage.getItem(KEY));
export const savePrefs = (prefs: SectionPrefs) => localStorage.setItem(KEY, JSON.stringify(prefs));
