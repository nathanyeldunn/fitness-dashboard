import { db } from "./database";
import { getCalendarSettings, getCalendarDaysInRange } from "./calendar";
import { getLogMenuData } from "./planPointer";
import { addDaysISO, weekdayOfISO } from "../dateUtils";

/** Training days in the plan week that was current in the week starting `start`; null with no plan. */
async function planWeekSize(start: string): Promise<number | null> {
  // The plan week of the first session finished that week, else the one queued next.
  const done = (await getCalendarDaysInRange(start, addDaysISO(start, 6)))
    .filter((c) => c.status === "completed")
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  const dayId = done[0]?.dayId ?? (await getLogMenuData())?.next.dayId;
  const day = dayId ? await db.days.get(dayId) : undefined;
  if (!day) return null;
  const days = await db.days.where("weekId").equals(day.weekId).toArray();
  return days.filter((d) => d.kind === "training" && !d.archived).length || null;
}

/**
 * Weekly targets by week start (Sunday). A week's target is fixed the first
 * time it is seen and never recalculated. Tracking begins with the week this
 * first runs: earlier weeks have no target and are never judged.
 */
export async function getWeekTargets(today: string): Promise<Record<string, number>> {
  const stored = (await getCalendarSettings()).weekTargets ?? {};
  const current = addDaysISO(today, -weekdayOfISO(today));
  if (stored[current]) return stored;

  const last = Object.keys(stored).sort().pop();
  const added: Record<string, number> = {};
  // Also fills any weeks since the last one seen (the app wasn't opened).
  for (let w = last && last < current ? addDaysISO(last, 7) : current; w <= current; w = addDaysISO(w, 7)) {
    const size = await planWeekSize(w);
    if (size) added[w] = size;
  }
  if (Object.keys(added).length === 0) return stored;

  return db.transaction("rw", db.calendarSettings, async () => {
    const settings = await getCalendarSettings();
    const weekTargets = { ...added, ...settings.weekTargets };
    await db.calendarSettings.put({ ...settings, weekTargets });
    return weekTargets;
  });
}
