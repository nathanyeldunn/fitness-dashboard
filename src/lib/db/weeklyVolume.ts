import { db } from "./database";
import { getExerciseHistoryIndex } from "./exerciseHistoryIndex";
import { addDaysISO, todayISO } from "../dateUtils";
import { weeklyVolumeByGroup, type GroupVolume, type MuscleGroup, type WeeklyExerciseVolume } from "../muscles";

export interface VolumeWeek {
  /** First and last day (inclusive) of this 7-day window. */
  start: string;
  end: string;
  tonnage: number;
  hardSets: number;
  groups: Record<MuscleGroup, GroupVolume>;
  untagged: GroupVolume;
}

export const VOLUME_WEEKS = 4;

/** Four back-to-back 7-day windows ending on `endDate` (default today), newest first. Read-only rollup of logged weighted sets; nothing is stored. */
export async function getWeeklyVolume(endDate: string = todayISO()): Promise<VolumeWeek[]> {
  const today = endDate;
  const [history, tagRows] = await Promise.all([getExerciseHistoryIndex(), db.exerciseMuscleTags.toArray()]);
  const tagByKey = new Map(tagRows.map((t) => [t.key, { primary: t.primary, secondary: t.secondary }]));

  const weeks: VolumeWeek[] = [];
  for (let i = 0; i < VOLUME_WEEKS; i++) {
    const end = addDaysISO(today, -7 * i);
    const start = addDaysISO(end, -6);
    let tonnage = 0;
    let hardSets = 0;
    const rows: WeeklyExerciseVolume[] = [];
    for (const h of history) {
      if (h.setType !== "weightReps") continue;
      let exTonnage = 0;
      let exHard = 0;
      for (const s of h.sessions) {
        if (s.date >= start && s.date <= end) {
          exTonnage += s.volumeLoad;
          exHard += s.hardSets;
        }
      }
      tonnage += exTonnage;
      hardSets += exHard;
      if (exTonnage > 0 || exHard > 0) rows.push({ tonnage: exTonnage, hardSets: exHard, tag: tagByKey.get(h.key) ?? null });
    }
    weeks.push({ start, end, tonnage, hardSets, ...weeklyVolumeByGroup(rows) });
  }
  return weeks;
}
