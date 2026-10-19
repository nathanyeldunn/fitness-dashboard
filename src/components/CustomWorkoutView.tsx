import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import { markDayCompletedByDayId } from "../lib/db/calendar";
import {
  addCustomExercise,
  deleteCustomWorkout,
  getCustomExercises,
  getOrCreateCustomWorkout,
  setCustomWorkoutStatus,
  updateCustomWorkoutTitle,
} from "../lib/db/customWorkouts";
import type { CustomExerciseRecord, CustomWorkoutRecord, PerformedSetRecord } from "../lib/db/schema";
import { CustomExerciseCard } from "./CustomExerciseCard";
import { ElapsedClock } from "./ElapsedClock";
import { IndependentOneRepMaxTests } from "./IndependentOneRepMaxTests";
import { IconChevronLeft } from "./icons";
import { SaveTemplateSheet } from "./SaveTemplateSheet";

interface Props {
  date: string;
  onBack: () => void;
  onOpenPlanDay: (dayId: string) => void;
}

function formatDateLong(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function CustomWorkoutView({ date, onBack, onOpenPlanDay }: Props) {
  const [workout, setWorkout] = useState<CustomWorkoutRecord | null>(null);
  const [title, setTitle] = useState("");
  const [exercises, setExercises] = useState<CustomExerciseRecord[]>([]);
  const [performedByExercise, setPerformedByExercise] = useState<Map<string, PerformedSetRecord[]>>(new Map());
  const [scheduledPlanDayId, setScheduledPlanDayId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [show1RMTest, setShow1RMTest] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);

  async function loadExercises(workoutId: string) {
    const ex = await getCustomExercises(workoutId);
    const exerciseIds = ex.map((e) => e.id);
    const performed =
      exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
    const grouped = new Map<string, PerformedSetRecord[]>();
    for (const rec of performed) {
      const list = grouped.get(rec.exerciseId) ?? [];
      list.push(rec);
      grouped.set(rec.exerciseId, list);
    }
    setExercises(ex);
    setPerformedByExercise(grouped);
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      let wk = await getOrCreateCustomWorkout(date);
      // A template assigned ahead of time: the session really starts now, not when it was assigned.
      if (wk.fromTemplateUnopened) {
        const createdAt = new Date().toISOString();
        await db.customWorkouts.update(wk.id, { createdAt, fromTemplateUnopened: false });
        wk = { ...wk, createdAt, fromTemplateUnopened: false };
      }
      const calDays = (await db.calendarDays.where("scheduledDate").equals(date).toArray()).filter((c) => c.manuallyMoved && c.status !== "skipped");
      let planDayId: string | null = null;
      for (const cd of calDays) {
        const d = await db.days.get(cd.dayId);
        if (d?.kind === "training") {
          planDayId = d.id;
          break;
        }
      }
      if (cancelled) return;
      setWorkout(wk);
      setTitle(wk.title);
      setScheduledPlanDayId(planDayId);
      await loadExercises(wk.id);
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [date]);

  async function handleAddExercise() {
    if (!workout) return;
    await addCustomExercise(workout.id);
    await loadExercises(workout.id);
  }

  async function handleMarkComplete() {
    if (!workout) return;
    const next = workout.status === "completed" ? "in_progress" : "completed";
    await setCustomWorkoutStatus(workout.id, next);
    if (next === "completed" && scheduledPlanDayId && !workout.keepPlanDay) {
      await markDayCompletedByDayId(scheduledPlanDayId);
    }
    setWorkout({ ...workout, status: next });
    if (next === "completed") onBack();
  }

  async function handleDelete() {
    if (!workout) return;
    await deleteCustomWorkout(workout.id);
    onBack();
  }

  /** Backing out of a workout that was auto-created but never used shouldn't leave an empty override on the date. */
  async function discardIfEmpty() {
    if (workout && exercises.length === 0 && workout.status !== "completed") {
      await deleteCustomWorkout(workout.id);
    }
  }

  async function handleBack() {
    await discardIfEmpty();
    onBack();
  }

  async function handleSwitchToPlan() {
    if (!scheduledPlanDayId) return;
    await discardIfEmpty();
    onOpenPlanDay(scheduledPlanDayId);
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (!workout) return <p className="error">Couldn't open that workout.</p>;

  return (
    <div className="workout-log">
      <div className="workout-log__header">
        <button type="button" className="page-header__menu-btn" aria-label="Back" onClick={() => void handleBack()}>
          <IconChevronLeft width={20} height={20} />
        </button>
        <button type="button" className="btn-pill-sm" onClick={() => void handleMarkComplete()}>
          {workout.status === "completed" ? "Done" : "Finish"}
        </button>
      </div>

      <input
        className="custom-workout-view__title"
        value={title}
        placeholder="Workout title"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={(e) => void updateCustomWorkoutTitle(workout.id, e.target.value.trim() || "From-scratch workout")}
      />
      <p className="workout-log__date">
        {formatDateLong(date)} · {workout.templateName ? `from template “${workout.templateName}”` : "built from scratch"} · <ElapsedClock startedAt={workout.createdAt} />
      </p>

      <button
        type="button"
        className="btn-toggle btn-toggle--sm"
        aria-pressed={show1RMTest}
        onClick={() => setShow1RMTest((v) => !v)}
      >
        1RM test
      </button>
      {show1RMTest && <IndependentOneRepMaxTests />}

      {scheduledPlanDayId && (
        <button type="button" className="link-button" onClick={() => void handleSwitchToPlan()}>
          Switch to the scheduled workout for this day
        </button>
      )}

      <div className="workout-log__exercises">
        {exercises.map((ex) => (
          <CustomExerciseCard
            key={ex.id}
            exercise={ex}
            performedSets={performedByExercise.get(ex.id) ?? []}
            workoutDate={date}
            onChanged={() => void loadExercises(workout.id)}
          />
        ))}
        {exercises.length === 0 && <p className="muted">No exercises yet — add your first one below.</p>}
        <button type="button" className="btn-toggle" onClick={() => void handleAddExercise()}>
          + Add exercise
        </button>
      </div>

      {exercises.length > 0 && (
        <button type="button" className="link-button" onClick={() => setSavingTemplate(true)}>
          Save as template
        </button>
      )}
      {savingTemplate && (
        <SaveTemplateSheet source={{ customWorkoutId: workout.id }} defaultName={title || "From-scratch workout"} onClose={() => setSavingTemplate(false)} />
      )}

      <div className="custom-workout-view__delete">
        {confirmDelete ? (
          <span className="scheduled-plan-row__confirm">
            Delete this whole from-scratch workout and its logged sets?
            <button type="button" className="destructive" onClick={() => void handleDelete()}>
              Confirm
            </button>
            <button type="button" className="link-button" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" className="link-button" onClick={() => setConfirmDelete(true)}>
            Delete this workout
          </button>
        )}
      </div>
    </div>
  );
}
