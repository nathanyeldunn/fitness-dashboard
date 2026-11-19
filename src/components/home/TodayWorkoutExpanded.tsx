import { useEffect, useState } from "react";
import { db } from "../../lib/db/database";
import { addManualRestDay, isManualRestDay, removeManualRestDay } from "../../lib/db/calendar";
import { todayISO } from "../../lib/dateUtils";
import { getLastPerformanceForExercise, type LastPerformance } from "../../lib/db/exerciseHistory";
import { getTodayWorkout, startTodayWorkout, type TodayWorkout } from "../../lib/db/todayWorkout";
import { LogWorkoutSheet } from "../LogWorkoutSheet";
import { PlanStartingMaxes } from "../PlanStartingMaxes";
import { ExpandedShell } from "./ExpandedShell";
import { MethodTag, TargetDelta, loadTargets, num, targetReps, type Target } from "./targets";
import { lastSummary, setsReps, splitLabel } from "./TodayWorkoutWidget";

interface Props {
  onBack: () => void;
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  /** Templates live in the Workouts tab; this takes the user there. */
  onUseTemplate: () => void;
}

/** Expanded view of the Today's workout widget: today's plan day, its exercises with targets, and day-level actions. */
export function TodayWorkoutExpanded({ onBack, onOpenPlanDay, onBuildFromScratch, onUseTemplate }: Props) {
  return (
    <ExpandedShell title="Today's workout" onBack={onBack}>
      <TodayTab onOpenPlanDay={onOpenPlanDay} onBuildFromScratch={onBuildFromScratch} onUseTemplate={onUseTemplate} />
    </ExpandedShell>
  );
}

function TodayTab({
  onOpenPlanDay,
  onBuildFromScratch,
  onUseTemplate,
}: {
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onUseTemplate: () => void;
}) {
  const today = todayISO();
  const [version, setVersion] = useState(0);
  const [workout, setWorkout] = useState<TodayWorkout | null | undefined>(undefined);
  const [planId, setPlanId] = useState<string | null>(null);
  const [targets, setTargets] = useState<Map<string, Target>>(new Map());
  const [lastBy, setLastBy] = useState<Map<string, LastPerformance | null>>(new Map());
  const [showTargets, setShowTargets] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [isRest, setIsRest] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [maxesOpen, setMaxesOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getTodayWorkout().then(async (w) => {
      if (cancelled) return;
      setWorkout(w);
      if (!w) return;
      const day = await db.days.get(w.dayId);
      const week = day ? await db.weeks.get(day.weekId) : undefined;
      if (!cancelled) setPlanId(week?.planId ?? null);
      const [rows, lasts] = await Promise.all([
        loadTargets(w),
        Promise.all(w.exercises.map(async (e) => [e.id, await getLastPerformanceForExercise(e.name, w.dayId)] as const)),
      ]);
      if (cancelled) return;
      setTargets(new Map(rows.map((t) => [t.id, t])));
      setLastBy(new Map(lasts));
    });
    void isManualRestDay(today).then((r) => !cancelled && setIsRest(r));
    return () => {
      cancelled = true;
    };
  }, [version, today]);

  if (workout === undefined) return null;

  async function toggleRest() {
    if (isRest) await removeManualRestDay(today);
    else await addManualRestDay(today);
    setVersion((v) => v + 1);
  }

  async function start() {
    if (!workout) return;
    const dayId = await startTodayWorkout(workout);
    if (dayId) onOpenPlanDay(dayId);
  }

  const logged = workout?.state === "logged";
  const split = workout ? splitLabel(workout) : null;

  return (
    <div className="expanded__body">
      <section className="expanded__card">
        {workout && split ? (
          <>
            <p className="expanded__eyebrow">{[workout.planName, split.weekDay].filter(Boolean).join(" · ")}</p>
            <div className="expanded__hero">
              <h2>{split.name}</h2>
              <span className={logged ? "expanded__pill expanded__pill--ok" : "expanded__pill"}>
                {logged ? "Logged today" : "Not started"}
              </span>
            </div>
            <button type="button" className="expanded__primary" onClick={() => void start()}>
              {logged ? "Open workout" : "Start workout"}
            </button>
          </>
        ) : (
          <>
            <div className="expanded__hero">
              <h2>No plan scheduled</h2>
            </div>
            <p className="muted">Import a plan or add one to your queue under Plans, or build a workout from scratch.</p>
          </>
        )}
        <div className="expanded__actions">
          <button type="button" className="expanded__secondary" onClick={() => onBuildFromScratch(today)}>
            Build from scratch
          </button>
          <button type="button" className="expanded__secondary" onClick={onUseTemplate}>
            Use template
          </button>
        </div>
        {workout && (
          <button type="button" className="link-button" onClick={() => setLogOpen(true)}>
            Skip, jump a week, or pick another plan day
          </button>
        )}
      </section>

      {workout && (
        <section className="expanded__card">
          <div className="expanded__row">
            <h3>Exercises · {workout.exercises.length}</h3>
            <label className="expanded__toggle">
              <input type="checkbox" checked={showTargets} onChange={(e) => setShowTargets(e.target.checked)} />
              Show targets
            </label>
          </div>
          <ul className="expanded__list">
            {workout.exercises.map((e) => {
              const last = lastBy.get(e.id);
              const t = showTargets ? targets.get(e.id) : undefined;
              const w = t?.prog.suggestion.weight ?? null;
              const isOpen = open === e.id;
              const lastLine = last ? `Last ${lastSummary(last)}` : "No history yet";
              const body = (
                <>
                  <span className="expanded__row">
                    <span className="expanded__ex">
                      {e.name} {t && <MethodTag t={t} />}
                      {t && t.prog.suggestion.flags.length > 0 && <span className="tt__flag"> ⚑</span>}
                    </span>
                    <span>{setsReps(e)}</span>
                  </span>
                  <span className="expanded__row expanded__sub">
                    <span>
                      {t ? (
                        <>
                          {w === null ? "No target" : (
                            <>
                              Target <b className="tt__w">{num(w)}</b> {targetReps(t)}
                            </>
                          )}{" "}
                          <TargetDelta t={t} />
                        </>
                      ) : (
                        [e.rpe ? `RPE ${e.rpe}` : "", e.load ?? ""].filter(Boolean).join(" · ")
                      )}
                    </span>
                    <span>{lastLine}</span>
                  </span>
                </>
              );
              return (
                <li key={e.id}>
                  {t ? (
                    <button type="button" className="expanded__exbtn" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                      {body}
                    </button>
                  ) : (
                    <div className="expanded__exbtn">{body}</div>
                  )}
                  {t && isOpen && (
                    <div className="tt__why">
                      {t.prog.suggestion.derivation.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                      {t.prog.suggestion.flags.map((line, i) => (
                        <div key={`f${i}`} className="tt__why-flag">
                          {line}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {showTargets && <p className="muted expanded__hint">Tap a lift to see how its target was worked out.</p>}
        </section>
      )}

      <section className="expanded__card">
        <div className="expanded__row">
          <span>{isRest ? "Today is marked a rest day" : "Rest day instead"}</span>
          <button type="button" className="link-button" onClick={() => void toggleRest()}>
            {isRest ? "Remove rest day" : "Mark rest day"}
          </button>
        </div>
        {planId && (
          <>
            <button type="button" className="expanded__row expanded__linkrow" aria-expanded={maxesOpen} onClick={() => setMaxesOpen((v) => !v)}>
              <span>Plan starting maxes</span>
              <span className="muted">{maxesOpen ? "Hide" : "Show"}</span>
            </button>
            {maxesOpen && <PlanStartingMaxes planId={planId} />}
          </>
        )}
      </section>

      {logOpen && (
        <LogWorkoutSheet
          onClose={() => setLogOpen(false)}
          onSelectDay={onOpenPlanDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={async () => setVersion((v) => v + 1)}
        />
      )}
    </div>
  );
}
