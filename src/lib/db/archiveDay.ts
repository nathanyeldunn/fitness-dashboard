import { db } from "./database";
import type { CalendarDayRecord, DayRecord } from "./schema";

/**
 * Freezes an attempt at a plan day so the day can be done again without losing
 * it: the logged sets, 1RM test records and this calendar entry move to an
 * archived copy of the day, leaving the original day empty. Call inside a
 * transaction covering days, exercises, performedSets, trainingMaxes and
 * calendarDays.
 */
export async function archiveAttempt(cd: CalendarDayRecord, day: DayRecord): Promise<void> {
  const archivedDayId = `day_${crypto.randomUUID()}`;
  await db.days.add({ ...day, id: archivedDayId, archived: true });

  const exercises = await db.exercises.where("dayId").equals(day.id).toArray();
  const newIdByOld = new Map(exercises.map((e) => [e.id, `exercise_${crypto.randomUUID()}`]));
  await db.exercises.bulkAdd(exercises.map((e) => ({ ...e, id: newIdByOld.get(e.id)!, dayId: archivedDayId })));
  await db.performedSets
    .where("exerciseId")
    .anyOf([...newIdByOld.keys()])
    .modify((s) => {
      s.exerciseId = newIdByOld.get(s.exerciseId)!;
    });
  await db.trainingMaxes
    .filter((m) => m.sourceDayId === day.id)
    .modify((m) => {
      m.sourceDayId = archivedDayId;
      if (m.sourceExerciseId) m.sourceExerciseId = newIdByOld.get(m.sourceExerciseId) ?? m.sourceExerciseId;
    });

  await db.calendarDays.update(cd.id, { dayId: archivedDayId });
}
