import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { cancelWorkoutDay, markDayCompletedByDayId } from "../lib/db/calendar";
import type { CalendarDayRecord, DayRecord, ExerciseRecord, PerformedSetRecord, WeekRecord } from "../lib/db/schema";
import { ElapsedClock } from "./ElapsedClock";
import { ExerciseLogCard } from "./ExerciseLogCard";
import { IconChevronLeft } from "./icons";
import { SaveTemplateSheet } from "./SaveTemplateSheet";

/** How often to re-check for the day's earliest logged set, to catch the session's actual start once the first set lands (ExerciseLogCard logs sets locally and doesn't call back up to here). */
const SESSION_START_POLL_MS = 5000;

function formatDateShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

interface Props {
  dayId: string;
  onBack: () => void;
  onBuildFromScratch: (date: string) => void;
}

/** Earliest `updatedAt` among a day's logged sets — this session's de-facto start time, since no `startedAt` is tracked directly. */
function earliestUpdatedAt(sets: PerformedSetRecord[]): string | null {
  if (sets.length === 0) return null;
  return sets.reduce((min, s) => (s.updatedAt < min ? s.updatedAt : min), sets[0].updatedAt);
}

export function WorkoutLogView({ dayId, onBack, onBuildFromScratch }: Props) {
  const [day, setDay] = useState<DayRecord | null>(null);
  const [week, setWeek] = useState<WeekRecord | null>(null);
  const [exercises, setExercises] = useState<ExerciseRecord[]>([]);
  const [performedByExercise, setPerformedByExercise] = useState<Map<string, PerformedSetRecord[]>>(new Map());
  const [calendarDay, setCalendarDay] = useState<CalendarDayRecord | null>(null);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);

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
        setSessionStartedAt(earliestUpdatedAt(performed));
        setConfirmCancel(false);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dayId]);

  // ExerciseLogCard logs sets straight to IndexedDB without calling back up to
  // this view, so the only way to notice the day's first logged set (and
  // start the elapsed clock) is to periodically re-check for one.
  useEffect(() => {
    if (day?.kind !== "training" || exercises.length === 0) return;
    const exerciseIds = exercises.map((e) => e.id);
    let cancelled = false;
    async function poll() {
      const performed = await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray();
      if (!cancelled) setSessionStartedAt(earliestUpdatedAt(performed));
    }
    const id = setInterval(() => void poll(), SESSION_START_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [day, exercises]);

  async function handleMarkComplete() {
    await markDayCompletedByDayId(dayId);
    await refreshCalendarDay();
    onBack();
  }

  async function handleCancelWorkout() {
    await cancelWorkoutDay(dayId);
    setConfirmCancel(false);
    onBack();
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (!day) return <p className="error">Couldn't find that day.</p>;

  const templateName = [week?.label, day.label].filter(Boolean).join(" ") || day.displayId;

  return (
    <div className="workout-log">
      {savingTemplate && <SaveTemplateSheet source={{ dayId }} defaultName={templateName} onClose={() => setSavingTemplate(false)} />}
      <div className="workout-log__header">
        <button type="button" className="page-header__menu-btn" aria-label="Back" onClick={onBack}>
          <IconChevronLeft width={20} height={20} />
        </button>
        {day.kind === "training" && (
          <button type="button" className="btn-pill-sm" onClick={() => void handleMarkComplete()}>
            {calendarDay?.status === "completed" ? "Done" : "Finish"}
          </button>
        )}
      </div>
      <h1>{[week?.label, day.label].filter(Boolean).join(" ")}</h1>
      {calendarDay && (
        <p className="workout-log__date">
          {formatDateShort(calendarDay.scheduledDate)}
          {day.kind === "training" && (
            <>
              {" · "}
              <ElapsedClock startedAt={sessionStartedAt} />
            </>
          )}
        </p>
      )}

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

      <div className="workout-log__footer">
        {day.kind === "training" && exercises.length > 0 && (
          <button type="button" className="link-button" onClick={() => setSavingTemplate(true)}>
            Save as template
          </button>
        )}
        {calendarDay && (
          <button type="button" className="link-button" onClick={() => onBuildFromScratch(calendarDay.scheduledDate)}>
            {day.kind === "rest" ? "Build a workout from scratch" : "Log a from-scratch workout instead"}
          </button>
        )}
        {confirmCancel ? (
          <div className="workout-log__cancel-confirm">
            <p className="workout-log__cancel-confirm__text">
              Are you sure you want to cancel this workout? This deletes every logged set for this day.
            </p>
            <div className="workout-log__cancel-confirm__actions">
              <button type="button" className="success" onClick={() => setConfirmCancel(false)}>
                No
              </button>
              <button type="button" className="destructive" onClick={() => void handleCancelWorkout()}>
                Yes
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="destructive" onClick={() => setConfirmCancel(true)}>
            Cancel Workout
          </button>
        )}
      </div>
    </div>
  );
}
