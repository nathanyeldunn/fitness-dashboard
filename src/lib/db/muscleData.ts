import { db } from "./database";
import { getExerciseHistoryIndex } from "./exerciseHistoryIndex";
import { addDaysISO, todayISO } from "../dateUtils";
import {
  computeSubProgress,
  groupProgress,
  groupProvisional,
  overallAverage,
  progressSeries,
  suggestMuscles,
  type MuscleGroup,
  type MuscleTag,
  type Subgroup,
  type SubProgress,
  type TaggedExercise,
} from "../muscles";

export interface UntaggedExercise {
  key: string;
  name: string;
  suggestion: MuscleTag | null;
  sessionCount: number;
}

export interface MuscleSnapshot {
  sub: Record<Subgroup, SubProgress | null>;
  groups: Record<MuscleGroup, number | null>;
  groupsProvisional: Record<MuscleGroup, boolean>;
  average: number | null;
  /** Every weight/reps exercise with logged history, tagged or not, for the tagging screen. */
  exercises: (UntaggedExercise & { tag: MuscleTag | null })[];
  untaggedCount: number;
}

export async function saveMuscleTag(name: string, tag: MuscleTag): Promise<void> {
  await db.exerciseMuscleTags.put({ key: name.trim().toLowerCase(), name: name.trim(), primary: tag.primary, secondary: tag.secondary });
}

export async function clearMuscleTag(name: string): Promise<void> {
  await db.exerciseMuscleTags.delete(name.trim().toLowerCase());
}

export async function getMuscleSnapshot(asOf: string = todayISO()): Promise<MuscleSnapshot> {
  const [history, tagRows] = await Promise.all([getExerciseHistoryIndex(), db.exerciseMuscleTags.toArray()]);
  const tagByKey = new Map(tagRows.map((t) => [t.key, { primary: t.primary, secondary: t.secondary } as MuscleTag]));

  const tagged: TaggedExercise[] = [];
  const exercises: MuscleSnapshot["exercises"] = [];
  for (const h of history) {
    if (h.setType === "assisted") continue;
    const tag = tagByKey.get(h.key) ?? null;
    exercises.push({ key: h.key, name: h.name, suggestion: tag ? null : suggestMuscles(h.name), sessionCount: h.sessions.length, tag });
    if (!tag) continue;
    const sessions = progressSeries(h.setType, h.sessions.filter((s) => s.date <= asOf));
    tagged.push({ key: h.key, name: h.name, tag, sessions });
  }

  const sub = computeSubProgress(tagged, asOf, addDaysISO);
  return {
    sub,
    groups: groupProgress(sub),
    groupsProvisional: groupProvisional(sub),
    average: overallAverage(sub),
    exercises: exercises.sort((a, b) => Number(!!a.tag) - Number(!!b.tag) || a.name.localeCompare(b.name)),
    untaggedCount: exercises.filter((e) => !e.tag).length,
  };
}
