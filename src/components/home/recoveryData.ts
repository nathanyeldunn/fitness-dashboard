import { addDaysISO } from "../../lib/dateUtils";
import { getGoalSettings } from "../../lib/db/goals";
import { getRecoveryEntriesInRange, hasEverLogged } from "../../lib/db/recovery";
import type { GoalSettingsRecord, RecoveryKind, SleepEntryRecord } from "../../lib/db/schema";
import { getSleepEntriesInRange } from "../../lib/db/sleep";

export interface RecoveryData {
  /** The date this data was loaded for; cards only render once it matches the visible date. */
  date: string;
  goals: GoalSettingsRecord;
  /** Seven wake dates ending on `date`, oldest first. */
  nights: { date: string; entry: SleepEntryRecord | undefined }[];
  /** Minutes per day for the same seven days, per modality. */
  minutes: Record<RecoveryKind, number[]>;
  adopted: Record<RecoveryKind, boolean>;
  /** Most recent night before the visible one, used to prefill bed/wake times. */
  lastTimes: { bed: string; wake: string } | null;
}

export async function loadRecoveryData(date: string): Promise<RecoveryData> {
  const start = addDaysISO(date, -6);
  const [goals, sleepRows, recRows, cardioEver, saunaEver] = await Promise.all([
    getGoalSettings(),
    getSleepEntriesInRange(addDaysISO(date, -40), date),
    getRecoveryEntriesInRange(start, date),
    hasEverLogged("cardio"),
    hasEverLogged("sauna"),
  ]);
  const byDate = new Map(sleepRows.map((s) => [s.wakeDate, s]));
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
  const minutes = { cardio: days.map(() => 0), sauna: days.map(() => 0) } as Record<RecoveryKind, number[]>;
  for (const r of recRows) {
    const idx = days.indexOf(r.loggedDate);
    if (idx >= 0) minutes[r.kind][idx] = r.minutes;
  }
  const prior = sleepRows.filter((s) => s.wakeDate < date).sort((a, b) => b.wakeDate.localeCompare(a.wakeDate))[0];
  return {
    date,
    goals,
    nights: days.map((d) => ({ date: d, entry: byDate.get(d) })),
    minutes,
    adopted: { cardio: cardioEver, sauna: saunaEver },
    lastTimes: prior ? { bed: prior.bedTime, wake: prior.wakeTime } : null,
  };
}
