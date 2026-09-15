import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { markDayCompletedByDayId } from "../lib/db/calendar";
import type { CalendarDayRecord, DayRecord, ExerciseRecord, PerformedSetRecord, WeekRecord } from "../lib/db/schema";
import { ExerciseLogCard } from "./ExerciseLogCard";

interface Props {
  dayId: string;
  onBack: () => void;
  onBuildFromScratch: (date: string) => void;
}

export function WorkoutLogView({ dayId, onBack, onBuildFromScratch }: Props) {
  const [day, setDay] = useState<DayRecord | null>(null);
  const [week, setWeek] = useState<WeekRecord | null>(null);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [performedByExercise, setPerformedByExercise] = useState<Map<string, PerformedSetRecord[]>>(new Map());
  const [calendarDay, setCalendarDay] = useState<CalendarDayRecord | null>(null);
  const [loading, setLoading] = useState(true);

  async function refreshCalendarDay() {
    const calDay = await db.calendarDays.where("dayId").equals(dayId).first();
    setCalendarDay(calDay ?? null);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const d = await db.days.get(dayId);
      if (!d) {
        setLoading(false);
        return;
      }
      const [w, ex, calDay] = await Promise.all([
        db.weeks.get(d.weekId),
        db.exercises.where("dayId").equals(dayId).sortBy("order"),
        db.calendarDays.where("dayId").equals(dayId).first(),
      ]);
      const exerciseIds = ex.map((e) => e.id);
      const performed = exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
      const grouped = new Map<string, PerformedSetRecord[]>();
      for (const rec of performed) {
        const list = grouped.get(rec.exerciseId) ?? [];
        list.push(rec);
        grouped.set(rec.exerciseId, list);
      }

      if (!cancelled) {
        setDay(d);
        setWeek(w ?? null);
        setExercises(ex);
        setPerformedByExercise(grouped);
        setCalendarDay(calDay ?? null);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dayId]);

  async function handleMarkComplete() {
    await markDayCompletedByDayId(dayId);
    await refreshCalendarDay();
    onBack();
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (!day) return <p className="error">Couldn't find that day.</p>;

  return (
    <div className="workout-log">
      <button type="button" className="link-button" onClick={onBack}>
        Back
      </button>
      <h1>{[week?.label, day.label].filter(Boolean).join(" ")}</h1>

      {day.kind === "rest" ? (
        <p className="muted">Rest day — nothing to log.</p>
      ) : (
        <div className="workout-log__exercises">
          {exercises.map((ex) => (
            <ExerciseLogCard
              key={ex.id}
              exercise={ex}
              performedSets={performedByExercise.get(ex.id) ?? []}
              planId={day.planId}
            />
          ))}
        </div>
      )}

      {day.kind === "training" && (
        <div className="workout-log__complete">
          <button type="button" className="success" onClick={() => void handleMarkComplete()}>
            {calendarDay?.status === "completed" ? "Workout complete" : "Mark workout complete"}
          </button>
        </div>
      )}

      {calendarDay && (
        <div className="workout-log__from-scratch">
          <button type="button" className="link-button" onClick={() => onBuildFromScratch(calendarDay.scheduledDate)}>
            {day.kind === "rest" ? "Build a workout from scratch" : "Log a from-scratch workout instead"}
          </button>
        </div>
      )}
    </div>
  );
}
