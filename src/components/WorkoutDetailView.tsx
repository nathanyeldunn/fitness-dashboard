import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import type { CanonicalLift, ExerciseSetType, PerformedSetRecord, PerformedSetRole } from "../lib/db/schema";
import { hasWeightColumn, setTypePlaceholders } from "../lib/setTypes";
import { IconChevronLeft } from "./icons";
import { RetroOneRepMaxTest } from "./RetroOneRepMaxTest";
import { SaveTemplateSheet } from "./SaveTemplateSheet";

/** Structural subset shared by ExerciseRecord and CustomExerciseRecord — everything this read-only view needs to render either one identically. */
interface ExerciseLike {
  id: string;
  name: string;
  variation: string | null;
  setType: ExerciseSetType;
  notes: string | null;
  warmupSets: string | null;
  workingSets: string | null;
  reps: string | null;
  load: string | null;
  percent1RM: string | null;
  rpe: string | null;
  rest: string | null;
  isOneRepMaxTest: boolean;
  /** Plan exercises: canonicalLiftOverride. Custom: canonicalLift. */
  liftChoice: CanonicalLift | "none" | null;
}

interface Props {
  /** Exactly one of these is set, matching WorkoutHistoryEntry. */
  dayId: string | null;
  customWorkoutId: string | null;
  onBack: () => void;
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

function formatDuration(ms: number | null): string {
  if (ms === null) return "Duration not recorded";
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function setRoleBadgeLabel(role: PerformedSetRole, setNumber: number): string {
  if (role === "warmup") return "W";
  if (role === "dropSet") return "D";
  return String(setNumber);
}

/**
 * Read-only summary of one finished workout (plan day or from-scratch),
 * reached by tapping a row in the History feed. Deliberately separate from
 * the live-logging WorkoutLogView/CustomWorkoutView — no inputs, no timers,
 * no "Finish"/"Cancel" actions, just what happened.
 */
export function WorkoutDetailView({ dayId, customWorkoutId, onBack }: Props) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const [exercises, setExercises] = useState<ExerciseLike[]>([]);
  const [performedByExercise, setPerformedByExercise] = useState<Map<string, PerformedSetRecord[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [planId, setPlanId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    async function groupPerformed(exerciseIds: string[]) {
      const performed = exerciseIds.length > 0 ? await db.performedSets.where("exerciseId").anyOf(exerciseIds).toArray() : [];
      const grouped = new Map<string, PerformedSetRecord[]>();
      for (const rec of performed) {
        const list = grouped.get(rec.exerciseId) ?? [];
        list.push(rec);
        grouped.set(rec.exerciseId, list);
      }
      return { performed, grouped };
    }

    void (async () => {
      if (dayId) {
        const day = await db.days.get(dayId);
        if (!day) {
          if (!cancelled) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }
        const [week, ex, calDay] = await Promise.all([
          db.weeks.get(day.weekId),
          db.exercises.where("dayId").equals(dayId).sortBy("order"),
          db.calendarDays.where("dayId").equals(dayId).first(),
        ]);
        const { performed, grouped } = await groupPerformed(ex.map((e) => e.id));
        if (cancelled) return;

        const startedAt =
          performed.length > 0 ? performed.reduce((min, s) => (s.updatedAt < min ? s.updatedAt : min), performed[0].updatedAt) : null;

        setTitle([week?.label, day.label].filter(Boolean).join(" ") || day.displayId);
        setDate(calDay?.scheduledDate ?? null);
        setDurationMs(startedAt && calDay?.endedAt ? new Date(calDay.endedAt).getTime() - new Date(startedAt).getTime() : null);
        setPlanId(week?.planId ?? null);
        setExercises(ex.map((e) => ({ ...e, liftChoice: e.canonicalLiftOverride ?? null })));
        setPerformedByExercise(grouped);
        setLoading(false);
      } else if (customWorkoutId) {
        const workout = await db.customWorkouts.get(customWorkoutId);
        if (!workout) {
          if (!cancelled) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }
        const ex = await db.customExercises.where("customWorkoutId").equals(customWorkoutId).sortBy("order");
        const { grouped } = await groupPerformed(ex.map((e) => e.id));
        if (cancelled) return;

        setTitle(workout.title);
        setDate(workout.date);
        setDurationMs(workout.endedAt ? new Date(workout.endedAt).getTime() - new Date(workout.createdAt).getTime() : null);
        setExercises(ex.map((e) => ({ ...e, liftChoice: e.canonicalLift })));
        setPerformedByExercise(grouped);
        setLoading(false);
      } else {
        setNotFound(true);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [dayId, customWorkoutId]);

  /** Fix a forgotten tick after the fact. Leaves updatedAt alone so the session's recorded start/duration don't shift. */
  async function toggleSetCompleted(set: PerformedSetRecord) {
    const next = !(set.completed ?? true);
    await db.performedSets.update(set.id, { completed: next });
    setPerformedByExercise((prev) => {
      const map = new Map(prev);
      map.set(
        set.exerciseId,
        (map.get(set.exerciseId) ?? []).map((s) => (s.id === set.id ? { ...s, completed: next } : s)),
      );
      return map;
    });
  }

  if (loading) return <p className="muted">Loading…</p>;
  if (notFound) return <p className="error">Couldn't find that workout.</p>;

  return (
    <div className="workout-log">
      <div className="workout-log__header">
        <button type="button" className="page-header__menu-btn" aria-label="Back" onClick={onBack}>
          <IconChevronLeft width={20} height={20} />
        </button>
      </div>
      <h1>{title}</h1>
      {exercises.length > 0 && (
        <button type="button" className="link-button" onClick={() => setSavingTemplate(true)}>
          Save as template
        </button>
      )}
      {savingTemplate && (
        <SaveTemplateSheet source={dayId ? { dayId } : { customWorkoutId }} defaultName={title} onClose={() => setSavingTemplate(false)} />
      )}
      {date && (
        <p className="workout-log__date">
          {formatDateLong(date)} · {formatDuration(durationMs)}
        </p>
      )}

      <div className="workout-log__exercises">
        {exercises.map((ex) => {
          const sets = [...(performedByExercise.get(ex.id) ?? [])].sort((a, b) => a.setNumber - b.setNumber);
          const placeholders = setTypePlaceholders(ex.setType);
          return (
            <div key={ex.id} className="exercise-log-card">
              <div className="exercise-log-card__header">
                <span className="exercise-log-card__name-input">{ex.name}</span>
              </div>
              {ex.variation && <p className="muted">{ex.variation}</p>}
              {ex.notes && <p className="exercise-log-card__notes">Notes: {ex.notes}</p>}

              <div className="presc-grid">
                <div>
                  <span className="k">Warm-up</span>
                  <span className="v">{ex.warmupSets ?? "—"}</span>
                </div>
                <div>
                  <span className="k">Working</span>
                  <span className="v">{ex.workingSets ?? "—"}</span>
                </div>
                <div>
                  <span className="k">Reps</span>
                  <span className="v">{ex.reps ?? "—"}</span>
                </div>
                <div>
                  <span className="k">Load</span>
                  <span className="v">{ex.load ?? "—"}</span>
                </div>
                <div>
                  <span className="k">%1RM</span>
                  <span className="v">{ex.percent1RM ?? "—"}</span>
                </div>
                <div>
                  <span className="k">RPE</span>
                  <span className="v">{ex.rpe ?? "—"}</span>
                </div>
                <div>
                  <span className="k">Rest</span>
                  <span className="v">{ex.rest ?? "—"}</span>
                </div>
              </div>

              {sets.length === 0 ? (
                <p className="muted">No sets logged.</p>
              ) : (
                <table className="set-table">
                  <thead>
                    <tr>
                      <th>Set</th>
                      {hasWeightColumn(ex.setType) && <th>{placeholders.weight}</th>}
                      <th>{placeholders.reps}</th>
                      <th>RPE</th>
                      <th> </th>
                    </tr>
                  </thead>
                  <tbody>
                    {sets.map((s) => (
                      <tr key={s.setNumber}>
                        <td>
                          <span className={`badge-set badge-set--${s.setRole ?? "working"}`}>
                            {setRoleBadgeLabel(s.setRole ?? "working", s.setNumber)}
                          </span>
                        </td>
                        {hasWeightColumn(ex.setType) && <td>{s.weight || "—"}</td>}
                        <td>{s.reps || "—"}</td>
                        <td>{s.rpe || "—"}</td>
                        <td>
                          <button
                            type="button"
                            className={(s.completed ?? true) ? "check check--complete" : "check"}
                            title={(s.completed ?? true) ? "Done — tap to mark not done" : "Not marked done — tap to mark done"}
                            onClick={() => void toggleSetCompleted(s)}
                          >
                            ✓
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <RetroOneRepMaxTest
                exercise={{ id: ex.id, name: ex.name, isOneRepMaxTest: ex.isOneRepMaxTest, liftChoice: ex.liftChoice }}
                kind={dayId ? "plan" : "custom"}
                date={date}
                planId={planId}
                dayId={dayId}
                sets={sets}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
