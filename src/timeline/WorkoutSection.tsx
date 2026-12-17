import { useState, type ReactNode } from "react";
import { CustomExerciseCard } from "../components/CustomExerciseCard";
import { ExerciseLogCard } from "../components/ExerciseLogCard";
import { IconCheck, IconDumbbell } from "../components/icons";
import { PlanStartingMaxes } from "../components/PlanStartingMaxes";
import { ProgressRing } from "../components/home/ProgressRing";
import { num, targetReps } from "../components/home/targets";
import { lastSummary, setsReps, splitLabel } from "../components/home/TodayWorkoutWidget";
import { todayISO } from "../lib/dateUtils";
import { markDayCompletedByDayId, isManualRestDay } from "../lib/db/calendar";
import { addCustomExercise, setCustomWorkoutStatus } from "../lib/db/customWorkouts";
import type { PerformedSetRecord } from "../lib/db/schema";
import { startTodayWorkout } from "../lib/db/todayWorkout";
import type { OpenScreen } from "./sections";
import { TimelineSection } from "./TimelineSection";
import { todayState } from "./todayState";
import { useDbData } from "./useDbData";
import { loadDayWorkout, setRestDay, type DayWorkout, type PlanSession } from "./workoutData";
import { setProgress } from "./workoutProgress";

interface Props {
  date: string;
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onUseTemplate: () => void;
  onPickWorkout: (date: string) => void;
  onOpenScreen: OpenScreen;
}

/** How many sets an exercise row previews before "+n". */
const PREVIEW_SETS = 3;

export function WorkoutSection({ date, onOpenPlanDay, onBuildFromScratch, onUseTemplate, onPickWorkout, onOpenScreen }: Props) {
  const data = useDbData(date, async () => ({ ...(await loadDayWorkout(date)), manualRest: await isManualRestDay(date) }));
  const isToday = date === todayISO();

  const logged = data ? [...data.plans.flatMap((p) => p.exercises), ...(data.custom?.exercises ?? [])] : [];
  const progress = data ? setProgress(logged, data.sets) : { done: 0, total: 0 };
  const names = data ? [...data.plans.map((p) => p.name), ...(data.custom ? [data.custom.workout.title] : [])] : [];
  const nextName = data?.next ? splitLabel(data.next.workout).name : null;
  const summary = names.length ? names.join(" + ") : (nextName ?? (data?.isRest ? "Rest day" : isToday ? "No plan scheduled" : "No workout logged"));
  const count = names.length ? logged.length : (data?.next?.workout.exercises.length ?? 0);
  const fraction = progress.total ? progress.done / progress.total : 0;

  return (
    <TimelineSection
      id="workout"
      icon={<IconDumbbell width={24} height={24} />}
      title="Workout"
      detail={data && [summary, count ? `${count} exercises` : ""].filter(Boolean).join(" · ")}
      aside={
        count > 0 && (
          <span className="tl-ring">
            <ProgressRing size={62} fraction={fraction} color="var(--accent)" strokeWidth={6}>
              <b>{Math.round(fraction * 100)}%</b>
            </ProgressRing>
          </span>
        )
      }
    >
      {data && (
        <>
          {data.plans.map((p) => (
            <PlanBlock key={p.dayId} session={p} sets={data.sets} onOpenPlanDay={onOpenPlanDay} />
          ))}
          {data.custom && <CustomBlock date={date} custom={data.custom} sets={data.sets} plans={data.plans} onOpen={() => onBuildFromScratch(date)} />}
          {data.next && <NextBlock next={data.next} onOpenPlanDay={onOpenPlanDay} />}
          {!data.next && names.length === 0 && <p className="muted">{data.isRest ? "Rest day. Nothing to log." : "Nothing logged for this day."}</p>}

          <div className="tl-rows">
            <Link onClick={() => onPickWorkout(date)}>{isToday ? "Skip, jump a week, or pick another plan day" : "Log a plan day for this date"}</Link>
            {!data.custom && <Link onClick={() => onBuildFromScratch(date)}>Build from scratch</Link>}
            {isToday && <Link onClick={onUseTemplate}>Use a template</Link>}
            {names.length === 0 && (
              <Link onClick={() => void setRestDay(date, !data.manualRest)}>{data.manualRest ? "Remove rest day" : "Mark as rest day"}</Link>
            )}
            {isToday && <Link onClick={() => onOpenScreen("today-workout")}>Targets and starting maxes</Link>}
          </div>
          {!isToday && data.plans[0] && <Maxes planId={data.plans[0].planId} />}
        </>
      )}
    </TimelineSection>
  );
}

function Link({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="tl-link" onClick={onClick}>
      <span>{children}</span>
      <b>›</b>
    </button>
  );
}

function Maxes({ planId }: { planId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? "Hide" : "Show"} plan starting maxes
      </button>
      {open && <PlanStartingMaxes planId={planId} />}
    </>
  );
}

/** A compact exercise line that opens the full set logger underneath. */
function ExerciseRow({ id, name, sub, preview, done, children }: { id: string; name: string; sub: string; preview: ReactNode; done: boolean; children?: ReactNode }) {
  const key = `ex:${id}`;
  const [open, setOpen] = useState(() => todayState.open.has(key));
  const [loaded, setLoaded] = useState(open);
  function toggle() {
    setOpen(!open);
    setLoaded(true);
    if (open) todayState.open.delete(key);
    else todayState.open.add(key);
  }
  const head = (
    <>
      <span className="tl-ex__name">
        <b>
          {name}
          {done && (
            <span className="tl-ex__done" aria-label="All sets done">
              <IconCheck width={10} height={10} />
            </span>
          )}
        </b>
        <span>{sub}</span>
      </span>
      <span className="tl-ex__sets">{preview}</span>
    </>
  );
  return (
    <li className="tl-ex">
      {children ? (
        <button type="button" className="tl-ex__head" aria-expanded={open} onClick={toggle}>
          {head}
        </button>
      ) : (
        <div className="tl-ex__head">{head}</div>
      )}
      {loaded && children && <div hidden={!open}>{children}</div>}
    </li>
  );
}

function rowState(exercise: { id: string; workingSets: string | null; reps: string | null }, sets: PerformedSetRecord[]) {
  const working = sets
    .filter((s) => s.exerciseId === exercise.id && (s.setRole ?? "working") !== "warmup" && (s.completed ?? true))
    .sort((a, b) => a.setNumber - b.setNumber);
  const { done, total } = setProgress([exercise], sets);
  const preview = working.length ? (
    <>
      {working.slice(0, PREVIEW_SETS).map((s, i) => (
        <span key={s.id}>
          <i>Set {i + 1}</i>
          {[s.weight, s.reps].filter(Boolean).join(" × ") || "Done"}
        </span>
      ))}
      {working.length > PREVIEW_SETS && <span><i>More</i>+{working.length - PREVIEW_SETS}</span>}
    </>
  ) : (
    <span>
      <i>Planned</i>
      {[exercise.workingSets, exercise.reps].filter(Boolean).join(" × ") || "—"}
    </span>
  );
  return { preview, done: done >= total };
}

const byExercise = (sets: PerformedSetRecord[], id: string) => sets.filter((s) => s.exerciseId === id);

function PlanBlock({ session, sets, onOpenPlanDay }: { session: PlanSession; sets: PerformedSetRecord[]; onOpenPlanDay: (dayId: string) => void }) {
  const { done, total } = setProgress(session.exercises, sets);
  return (
    <div className="tl-block">
      <p className="tl-eyebrow">{session.context}</p>
      <h3>{session.name}</h3>
      <p className="muted">
        {session.exercises.length} exercises · {done} of {total} sets completed
      </p>
      <ul className="tl-exlist">
        {session.exercises.map((e) => (
          <ExerciseRow key={e.id} id={e.id} name={e.name} sub={e.variation ?? (e.rpe ? `RPE ${e.rpe}` : "")} {...rowState(e, sets)}>
            <ExerciseLogCard exercise={e} performedSets={byExercise(sets, e.id)} planId={session.planId} />
          </ExerciseRow>
        ))}
      </ul>
      <div className="expanded__actions">
        <button type="button" className="expanded__primary" onClick={() => void markDayCompletedByDayId(session.dayId)}>
          {session.completed ? "Finished ✓" : "Finish workout"}
        </button>
        <button type="button" className="expanded__secondary" onClick={() => onOpenPlanDay(session.dayId)}>
          Full screen, timer and cancel
        </button>
      </div>
    </div>
  );
}

function CustomBlock({ date, custom, sets, plans, onOpen }: { date: string; custom: NonNullable<DayWorkout["custom"]>; sets: PerformedSetRecord[]; plans: PlanSession[]; onOpen: () => void }) {
  const { workout, exercises } = custom;
  const { done, total } = setProgress(exercises, sets);

  async function finish() {
    const next = workout.status === "completed" ? "in_progress" : "completed";
    await setCustomWorkoutStatus(workout.id, next);
    // A started plan day this session stands in for counts as done too, as in the full-screen logger.
    if (next === "completed" && !workout.keepPlanDay) for (const p of plans) await markDayCompletedByDayId(p.dayId);
  }

  return (
    <div className="tl-block">
      <p className="tl-eyebrow">{workout.templateName ? `From template “${workout.templateName}”` : "Built from scratch"}</p>
      <h3>{workout.title}</h3>
      <p className="muted">
        {exercises.length} exercises · {done} of {total} sets completed
      </p>
      <ul className="tl-exlist">
        {exercises.map((e) => (
          <ExerciseRow key={e.id} id={e.id} name={e.name || "New exercise"} sub={e.variation ?? ""} {...rowState(e, sets)}>
            <CustomExerciseCard exercise={e} performedSets={byExercise(sets, e.id)} workoutDate={date} onChanged={() => {}} />
          </ExerciseRow>
        ))}
      </ul>
      <button
        type="button"
        className="tl-add"
        onClick={() => void addCustomExercise(workout.id).then((e) => todayState.open.add(`ex:${e.id}`))}
      >
        Add exercise <span>+</span>
      </button>
      <div className="expanded__actions">
        <button type="button" className="expanded__primary" onClick={() => void finish()}>
          {workout.status === "completed" ? "Finished ✓" : "Finish workout"}
        </button>
        <button type="button" className="expanded__secondary" onClick={onOpen}>
          Full screen, template and delete
        </button>
      </div>
    </div>
  );
}

/** The queued plan day before it is started: exercises with targets and last time's numbers. */
function NextBlock({ next, onOpenPlanDay }: { next: NonNullable<DayWorkout["next"]>; onOpenPlanDay: (dayId: string) => void }) {
  const { workout, targets, last } = next;
  const split = splitLabel(workout);
  return (
    <div className="tl-block">
      <p className="tl-eyebrow">{[workout.planName, split.weekDay].filter(Boolean).join(" · ")}</p>
      <h3>{split.name}</h3>
      <ul className="tl-exlist">
        {workout.exercises.map((e) => {
          const t = targets.get(e.id);
          const l = last.get(e.id);
          const weight = t?.prog.suggestion.weight ?? null;
          return (
            <ExerciseRow
              key={e.id}
              id={e.id}
              name={e.name}
              sub={l ? `Last ${lastSummary(l)}` : "No history yet"}
              done={false}
              preview={
                <>
                  <span><i>Planned</i>{setsReps(e) || "—"}</span>
                  {t && weight !== null && <span><i>Target</i>{num(weight)} {targetReps(t)}</span>}
                </>
              }
            />
          );
        })}
      </ul>
      {/* Starting puts the day on today; the loggers then appear here. */}
      <button type="button" className="expanded__primary" onClick={() => void startTodayWorkout(workout)}>
        Start workout
      </button>
      <button type="button" className="link-button" onClick={() => void startTodayWorkout(workout).then((id) => id && onOpenPlanDay(id))}>
        Start in full screen
      </button>
    </div>
  );
}
