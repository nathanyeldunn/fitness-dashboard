import { Fragment, useEffect, useState } from "react";
import type { ExerciseRecord, ExerciseSetType, PerformedSetRecord, PerformedSetRole } from "../lib/db/schema";
import { deletePerformedSet, upsertPerformedSet } from "../lib/db/performedSets";
import {
  setExerciseCanonicalLift,
  setExerciseName,
  setExerciseOneRepMaxTest,
  setExerciseSetType,
  setExerciseVariation,
} from "../lib/db/exercises";
import { getPlanStartingMax, logTrainingMax } from "../lib/db/trainingMaxes";
import { getLastPerformanceForExercise, type LastPerformance } from "../lib/db/exerciseHistory";
import { getProgressionForPlanExercise, type ExerciseProgression } from "../lib/db/progressionLookup";
import { getMethodOverride, getProgressionIncrement, setMethodOverride, setProgressionIncrement } from "../lib/db/progressionSettings";
import { defaultMethodFor, parsePrescribedRpe, parseRepRange, type ProgressionMethod } from "../lib/progression";
import { db } from "../lib/db/database";
import { ProgressionControls, ProgressionSuggestion } from "./ProgressionSuggestion";
import {
  CANONICAL_LIFTS,
  computeLoadFromPercent,
  detectCanonicalLift,
  epley1RM,
  LIFT_LABELS,
  roundToPlate,
  type CanonicalLift,
} from "../lib/lifts";
import { DEFAULT_REST_SECONDS, parseRestSeconds } from "../lib/restTimer";
import { hasWeightColumn, setTypePlaceholders, SET_TYPE_OPTIONS } from "../lib/setTypes";
import { ProgressiveOverloadSheet } from "./ProgressiveOverloadSheet";
import { ExerciseDetailSheet } from "./ExerciseDetailSheet";
import { PlanStartingMaxForLift } from "./PlanStartingMaxForLift";
import { RestDurationInput } from "./RestDurationInput";
import { RestTimerBar } from "./RestTimerBar";
import { IconTrends } from "./icons";

const SET_TABLE_COLUMNS = 7;

interface Props {
  exercise: ExerciseRecord;
  performedSets: PerformedSetRecord[];
  planId: string;
}

function parseSetCount(value: string | null): number {
  if (!value) return 1;
  const match = /\d+/.exec(value);
  const n = match ? parseInt(match[0], 10) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 1;
}

interface SetRow {
  setNumber: number;
  weight: string;
  reps: string;
  rpe: string;
  setRole: PerformedSetRole;
  completed: boolean;
  /** True once the user has typed in this row — an auto-suggestion never touches a touched row. */
  touched: boolean;
  /** True while the row holds a suggested weight/reps that hasn't been saved yet (saved on first commit or tick). */
  unsavedPrefill: boolean;
  /** This set's own rest-timer duration — seeded from the prescribed rest (or the default) but independently adjustable per set. */
  restSeconds: number;
}

/** Cycles a set's role — the only way to log a warm-up or mark a drop set. */
const NEXT_SET_ROLE: Record<PerformedSetRole, PerformedSetRole> = {
  working: "warmup",
  warmup: "dropSet",
  dropSet: "working",
};

/**
 * A working set immediately followed by one or more drop sets, plus those
 * drop sets themselves, are one back-to-back complex — no rest until the
 * whole thing is done. So a set only gets a rest timer if it isn't a
 * warm-up and the set right after it isn't itself a drop set (i.e. it's a
 * plain working set with nothing dropping off it, or it's the last drop in
 * a run of them).
 */
function isRestEligible(row: SetRow, nextRow: SetRow | undefined): boolean {
  if (row.setRole === "warmup") return true;
  return (row.setRole === "working" || row.setRole === "dropSet") && (!nextRow || nextRow.setRole !== "dropSet");
}

function setRoleBadgeLabel(role: PerformedSetRole, setNumber: number): string {
  if (role === "warmup") return "W";
  if (role === "dropSet") return "D";
  return String(setNumber);
}

/** "Previous" column: last time's weight×reps for this exact set slot (matched by setNumber, not row position). */
function formatPreviousForSlot(last: LastPerformance | null, setNumber: number, setType: ExerciseSetType): string {
  const s = last?.sets.find((s) => s.setNumber === setNumber);
  if (!s) return "—";
  if (setType === "timed") {
    const duration = s.reps ? `${s.reps}s` : "—";
    return s.weight ? `${duration} (+${s.weight})` : duration;
  }
  if (setType === "repsOnly") return s.reps ? `${s.reps} reps` : "—";
  if (setType === "assisted") {
    const reps = s.reps ? `${s.reps} reps` : "—";
    return s.weight ? `${reps} (−${s.weight} assist)` : reps;
  }
  return `${s.weight || "—"}${s.reps ? `x${s.reps}` : ""}`;
}

export function ExerciseLogCard({ exercise, performedSets, planId }: Props) {
  const prescribedSetCount = parseSetCount(exercise.workingSets);
  const existingBySet = new Map(performedSets.map((p) => [p.setNumber, p]));
  const initialCount = Math.max(prescribedSetCount, ...performedSets.map((p) => p.setNumber), 0) || 1;
  const defaultRestSeconds = parseRestSeconds(exercise.rest) ?? DEFAULT_REST_SECONDS;

  const [rows, setRows] = useState<SetRow[]>(() =>
    Array.from({ length: initialCount }, (_, i) => {
      const setNumber = i + 1;
      const existing = existingBySet.get(setNumber);
      return {
        setNumber,
        weight: existing?.weight ?? "",
        reps: existing?.reps ?? "",
        rpe: existing?.rpe ?? "",
        setRole: existing?.setRole ?? "working",
        completed: existing ? (existing.completed ?? true) : false,
        touched: false,
        unsavedPrefill: false,
        restSeconds: defaultRestSeconds,
      };
    }),
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const [progression, setProgression] = useState<ExerciseProgression | null>(null);
  const [methodChoice, setMethodChoice] = useState<ProgressionMethod | null | undefined>(undefined);
  const [nextSetNumber, setNextSetNumber] = useState(initialCount + 1);
  const [isOneRepMaxTest, setIsOneRepMaxTest] = useState(exercise.isOneRepMaxTest);
  const [setType, setSetType] = useState<ExerciseSetType>(exercise.setType ?? "weightReps");
  const [showOptions, setShowOptions] = useState(false);
  const [loadControl, setLoadControl] = useState<{ override: ProgressionMethod | null; defaultMethod: ProgressionMethod; increment: number } | null>(null);
  const [showTrend, setShowTrend] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [showPrescribed, setShowPrescribed] = useState(true);
  const [name, setName] = useState(exercise.name);
  const [variation, setVariation] = useState(exercise.variation ?? "");

  const autoDetectedLift = detectCanonicalLift(name);
  const [liftOverride, setLiftOverride] = useState(exercise.canonicalLiftOverride);
  const lift: CanonicalLift | null = liftOverride === "none" ? null : (liftOverride ?? autoDetectedLift);
  const showLiftPicker = Boolean(exercise.percent1RM) || isOneRepMaxTest;

  const [planMax, setPlanMax] = useState<number | null>(null);
  const [maxApplied, setMaxApplied] = useState(false);
  const [lastPerformance, setLastPerformance] = useState<LastPerformance | null>(null);
  const [restTimer, setRestTimer] = useState<{ setNumber: number; endsAt: number; totalSeconds: number } | null>(
    null,
  );

  // A prescribed %1RM on a lift with a known plan max always supersedes history-based progression.
  const liveLoad =
    lift && planMax !== null && exercise.percent1RM ? computeLoadFromPercent(planMax, exercise.percent1RM) : null;
  const percentReps = parseRepRange(exercise.reps)?.low ?? null;
  const percentRpe = parsePrescribedRpe(exercise.rpe);
  const percentRange = liveLoad ? (liveLoad.low === liveLoad.high ? `${liveLoad.low}` : `${liveLoad.low}–${liveLoad.high}`) : null;

  useEffect(() => {
    if (!lift) {
      setPlanMax(null);
      return;
    }
    let cancelled = false;
    void getPlanStartingMax(planId, lift).then((rec) => {
      if (!cancelled) setPlanMax(rec?.value ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [planId, lift]);

  // Already logged for this exercise (e.g. marked as a test after the fact earlier)? Don't offer to log it twice.
  useEffect(() => {
    void db.trainingMaxes.filter((t) => t.sourceExerciseId === exercise.id).count().then((n) => setMaxApplied(n > 0));
  }, [exercise.id]);

  useEffect(() => {
    let cancelled = false;
    void getLastPerformanceForExercise(name, exercise.dayId).then((result) => {
      if (!cancelled) setLastPerformance(result);
    });
    return () => {
      cancelled = true;
    };
  }, [name, exercise.dayId]);

  // Suggested weight x reps for the next session, pre-filled into untouched, not-yet-saved rows only.
  useEffect(() => {
    if (setType !== "weightReps") {
      setProgression(null);
      return;
    }
    if (liveLoad) {
      setProgression(null);
      // A single percentage pre-fills its exact load; a range is left blank (shown as the placeholder) for autoregulation.
      if (liveLoad.low !== liveLoad.high) return;
      setRows((prev) =>
        prev.map((r) => {
          const fresh = !existingBySet.has(r.setNumber) && r.weight === "" && r.reps === "";
          const eligible = r.setRole === "working" && !r.completed && !r.touched && (fresh || r.unsavedPrefill);
          return eligible
            ? { ...r, weight: String(liveLoad.low), reps: percentReps !== null ? String(percentReps) : r.reps, unsavedPrefill: true }
            : r;
        }),
      );
      return;
    }
    let cancelled = false;
    void getProgressionForPlanExercise({ ...exercise, name }, methodChoice).then((result) => {
      if (cancelled) return;
      setProgression(result);
      const { weight, reps } = result?.suggestion ?? { weight: null, reps: null };
      if (weight === null) return;
      setRows((prev) =>
        prev.map((r) => {
          const fresh = !existingBySet.has(r.setNumber) && r.weight === "" && r.reps === "";
          const eligible = r.setRole === "working" && !r.completed && !r.touched && (fresh || r.unsavedPrefill);
          return eligible ? { ...r, weight: String(weight), reps: reps !== null ? String(reps) : r.reps, unsavedPrefill: true } : r;
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [name, setType, methodChoice, exercise.id, refreshKey, liveLoad?.low, liveLoad?.high]);

  // Method / rounding settings are independent of whether a suggestion exists (no calendar date, or a %1RM target in charge).
  useEffect(() => {
    let cancelled = false;
    void Promise.all([getMethodOverride(name), getProgressionIncrement()]).then(([override, increment]) => {
      if (!cancelled) setLoadControl({ override: methodChoice === undefined ? override : methodChoice, defaultMethod: defaultMethodFor(name, exercise.reps), increment });
    });
    return () => {
      cancelled = true;
    };
  }, [name, methodChoice, refreshKey, exercise.reps]);

  async function changeMethod(method: ProgressionMethod | null) {
    setMethodChoice(method);
    await setMethodOverride(name, method);
  }

  async function changeIncrement(increment: number) {
    await setProgressionIncrement(increment);
    setRefreshKey((k) => k + 1);
  }

  async function commitName(value: string) {
    const trimmed = value.trim();
    if (!trimmed || trimmed === exercise.name) {
      setName(exercise.name);
      return;
    }
    setName(trimmed);
    await setExerciseName(exercise.id, trimmed);
  }

  async function commitVariation(value: string) {
    const trimmed = value.trim();
    setVariation(trimmed);
    await setExerciseVariation(exercise.id, trimmed || null);
  }

  async function toggleOneRepMaxTest(checked: boolean) {
    setIsOneRepMaxTest(checked);
    await setExerciseOneRepMaxTest(exercise.id, checked);
  }

  async function updateSetType(value: ExerciseSetType) {
    setSetType(value);
    await setExerciseSetType(exercise.id, value);
  }

  async function updateLiftOverride(value: string) {
    const next = value === "auto" ? null : value === "none" ? "none" : (value as CanonicalLift);
    setLiftOverride(next);
    await setExerciseCanonicalLift(exercise.id, next);
  }

  function updateRow(setNumber: number, field: "weight" | "reps" | "rpe", value: string) {
    setRows((prev) =>
      prev.map((r) => (r.setNumber === setNumber ? { ...r, [field]: value, touched: true } : r)),
    );
  }

  /** Saves a still-unsaved suggested weight/reps for this row, so ticking or editing another field never loses them. */
  async function persistPrefill(setNumber: number) {
    const row = rows.find((r) => r.setNumber === setNumber);
    if (!row?.unsavedPrefill) return;
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, unsavedPrefill: false } : r)));
    await upsertPerformedSet(exercise.id, setNumber, { weight: row.weight || null, reps: row.reps || null });
  }

  function updateRowRest(setNumber: number, seconds: number) {
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, restSeconds: seconds } : r)));
  }

  async function commitRow(setNumber: number, field: "weight" | "reps" | "rpe", value: string) {
    await persistPrefill(setNumber);
    await upsertPerformedSet(exercise.id, setNumber, { [field]: value || null });
  }

  async function cycleSetRole(setNumber: number) {
    const row = rows.find((r) => r.setNumber === setNumber);
    if (!row) return;
    const next = NEXT_SET_ROLE[row.setRole];
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, setRole: next } : r)));
    await upsertPerformedSet(exercise.id, setNumber, { setRole: next });
  }

  async function toggleCompleted(setNumber: number) {
    const index = rows.findIndex((r) => r.setNumber === setNumber);
    if (index === -1) return;
    const row = rows[index];
    const next = !row.completed;
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, completed: next } : r)));
    await persistPrefill(setNumber);
    await upsertPerformedSet(exercise.id, setNumber, { completed: next });

    if (next && isRestEligible(row, rows[index + 1]) && row.restSeconds > 0) {
      setRestTimer({ setNumber, endsAt: Date.now() + row.restSeconds * 1000, totalSeconds: row.restSeconds });
    } else if (!next && restTimer?.setNumber === setNumber) {
      setRestTimer(null);
    }
  }

  const suggestedWeight = liveLoad
    ? liveLoad.low === liveLoad.high
      ? liveLoad.low
      : null
    : (progression?.suggestion.weight ?? null);
  const suggestedReps = liveLoad ? percentReps : (progression?.suggestion.reps ?? null);
  const suggestedRpe = liveLoad ? percentRpe : (progression?.suggestion.rpe ?? null);

  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        setNumber: nextSetNumber,
        weight: suggestedWeight !== null ? String(suggestedWeight) : "",
        reps: suggestedWeight !== null && suggestedReps !== null ? String(suggestedReps) : "",
        rpe: "",
        setRole: "working",
        completed: false,
        touched: false,
        unsavedPrefill: suggestedWeight !== null,
        restSeconds: defaultRestSeconds,
      },
    ]);
    setNextSetNumber((n) => n + 1);
  }

  async function removeRow(setNumber: number) {
    setRows((prev) => prev.filter((r) => r.setNumber !== setNumber));
    await deletePerformedSet(exercise.id, setNumber);
    if (restTimer?.setNumber === setNumber) setRestTimer(null);
  }

  const calculatedMax = (() => {
    if (!isOneRepMaxTest) return null;
    const results = rows
      .map((r) => {
        const weight = parseFloat(r.weight);
        const reps = parseInt(r.reps, 10);
        if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) return null;
        return epley1RM(weight, reps);
      })
      .filter((v): v is number => v !== null);
    return results.length > 0 ? roundToPlate(Math.max(...results)) : null;
  })();

  async function applyCalculatedMax() {
    if (!lift || calculatedMax === null) return;
    // Back-dated to the workout's calendar date when it's in the past, so a retroactively marked test lands in the right spot in the 1RM history.
    const calDay = await db.calendarDays.where("dayId").equals(exercise.dayId).first();
    const today = new Date().toLocaleDateString("en-CA");
    const createdAt = calDay && calDay.scheduledDate < today ? `${calDay.scheduledDate}T12:00:00.000Z` : undefined;
    await logTrainingMax(lift, calculatedMax, "epley", { planId, dayId: exercise.dayId, exerciseId: exercise.id, createdAt });
    setMaxApplied(true);
  }

  return (
    <div className="exercise-log-card">
      <div className="exercise-log-card__header">
        <input
          className="exercise-log-card__name-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={(e) => void commitName(e.target.value)}
        />
        <button type="button" className="exercise-log-card__trend-chip" onClick={() => setShowTrend(true)}>
          <IconTrends width={13} height={13} /> Strength Index
        </button>
      </div>
      <div className="exercise-log-card__subrow">
        <input
          className="exercise-log-card__variation-input"
          placeholder="Variation (optional, e.g. Pause, Deficit)"
          value={variation}
          onChange={(e) => setVariation(e.target.value)}
          onBlur={(e) => void commitVariation(e.target.value)}
        />
        <label className="exercise-log-card__1rm-toggle">
          <input
            type="checkbox"
            checked={isOneRepMaxTest}
            onChange={(e) => void toggleOneRepMaxTest(e.target.checked)}
          />
          1RM test
        </label>
        <button type="button" className="link-button" aria-expanded={showOptions} onClick={() => setShowOptions((v) => !v)}>
          {showOptions ? "Hide options" : "Exercise options"}
        </button>
      </div>
      {showOptions && (
        <div className="exercise-log-card__options">
        <label className="exercise-log-card__set-type">
          Set type
          <select value={setType} onChange={(e) => void updateSetType(e.target.value as ExerciseSetType)}>
            {SET_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
          {showLiftPicker && (
        <label className="exercise-log-card__lift-picker">
          Training max
          <select value={liftOverride ?? "auto"} onChange={(e) => void updateLiftOverride(e.target.value)}>
            <option value="auto">
              Auto-detected{autoDetectedLift ? ` (${LIFT_LABELS[autoDetectedLift]})` : " (none found)"}
            </option>
            {CANONICAL_LIFTS.map((l) => (
              <option key={l} value={l}>
                {LIFT_LABELS[l]}
              </option>
            ))}
            <option value="none">None</option>
          </select>
        </label>
          )}
          {liveLoad && <span className="muted">A %1RM target is set, so it overrides method and rounding for this exercise.</span>}
          {setType === "weightReps" && loadControl && (
            <ProgressionControls
              control={loadControl}
              onMethodChange={(m) => void changeMethod(m)}
              onIncrementChange={(n) => void changeIncrement(n)}
            />
          )}
        </div>
      )}
      {exercise.notes && <p className="exercise-log-card__notes">Notes: {exercise.notes}</p>}
      {isOneRepMaxTest && (
        <div className="exercise-log-card__1rm-hint">
          {!lift && <p>Can't tell which lift this is from its name, so there's no training max to update.</p>}
          {lift && calculatedMax === null && (
            <p>Log a performed weight and reps above to calculate a 1RM with the Epley formula.</p>
          )}
          {lift && calculatedMax !== null && (
            <>
              <p>
                Calculated 1RM: <strong>{calculatedMax} lbs</strong> ({LIFT_LABELS[lift]})
                {planMax !== null && ` — this plan's current ${LIFT_LABELS[lift]} max is ${planMax} lbs`}
              </p>
              <button type="button" onClick={() => void applyCalculatedMax()} disabled={maxApplied}>
                {maxApplied
                  ? "Logged"
                  : `Update ${LIFT_LABELS[lift]} training max to ${calculatedMax} lbs`}
              </button>
              {maxApplied && (
                <>
                  <p className="muted">Apply this to a specific plan's starting max:</p>
                  <PlanStartingMaxForLift lift={lift} />
                </>
              )}
            </>
          )}
        </div>
      )}

      <div className="exercise-log-card__presc-toggle">
        <span className="exercise-log-card__presc-label">Prescribed targets</span>
        <button type="button" className="link-button" onClick={() => setShowPrescribed((v) => !v)}>
          {showPrescribed ? "Hide" : "Show"}
        </button>
      </div>

      {showPrescribed && (
        <div className="presc-grid">
          <div>
            <span className="k">Warm-up</span>
            <span className="v">{exercise.warmupSets ?? "—"}</span>
          </div>
          <div>
            <span className="k">Working</span>
            <span className="v">{exercise.workingSets ?? "—"}</span>
          </div>
          <div>
            <span className="k">Reps</span>
            <span className="v">{exercise.reps ?? "—"}</span>
          </div>
          <div>
            <span className="k">Load</span>
            <span className="v">{exercise.load ?? "—"}</span>
          </div>
          <div>
            <span className="k">%1RM</span>
            <span className="v">{exercise.percent1RM ?? "—"}</span>
          </div>
          <div>
            <span className="k">RPE</span>
            <span className="v">{exercise.rpe ?? "—"}</span>
          </div>
          <div>
            <span className="k">Rest</span>
            <span className="v">{exercise.rest ?? "—"}</span>
          </div>
          {liveLoad && (
            <div className="presc-grid__span2">
              <span className="k">Calculated load</span>
              <span className="v">
                {liveLoad.low === liveLoad.high ? `${liveLoad.low}` : `${liveLoad.low}–${liveLoad.high}`} lbs
                <span className="muted"> (this plan's {planMax} lb {lift && LIFT_LABELS[lift]} max)</span>
              </span>
            </div>
          )}
        </div>
      )}

      {liveLoad && lift && (
        <div className="progression-suggestion">
          <div className="progression-suggestion__main">
            <span className="progression-suggestion__label">Target</span>
            <strong>
              {percentRange} lb{percentReps !== null && ` × ${percentReps}`}
              {percentRpe !== null && ` @ RPE ${Math.round(percentRpe * 10) / 10}`}
            </strong>
            <span className="muted">
              {" "}
              ({exercise.percent1RM} of {planMax} lb {LIFT_LABELS[lift]} max
              {liveLoad.low !== liveLoad.high ? " — pick a load in this range by feel" : ""})
            </span>
          </div>
        </div>
      )}
      {!liveLoad && progression && (
        <ProgressionSuggestion progression={progression} />
      )}

      <table className="set-table">
        <thead>
          <tr>
            <th>Set</th>
            <th>Previous</th>
            {hasWeightColumn(setType) && <th>{setTypePlaceholders(setType).weight}</th>}
            <th>{setTypePlaceholders(setType).reps}</th>
            <th>RPE</th>
            <th> </th>
            <th> </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <Fragment key={row.setNumber}>
              <tr>
                <td>
                  <button
                    type="button"
                    className={`badge-set badge-set--${row.setRole}`}
                    title="Tap to cycle: working set → warm-up → drop set"
                    onClick={() => void cycleSetRole(row.setNumber)}
                  >
                    {setRoleBadgeLabel(row.setRole, row.setNumber)}
                  </button>
                </td>
                <td className="prev">{formatPreviousForSlot(lastPerformance, row.setNumber, setType)}</td>
                {hasWeightColumn(setType) && (
                <td>
                    <input
                      className="field"
                      placeholder={percentRange && setType === "weightReps" ? percentRange : setTypePlaceholders(setType).weight}
                      value={row.weight}
                      inputMode="decimal"
                      onChange={(e) => updateRow(row.setNumber, "weight", e.target.value)}
                      onBlur={(e) => void commitRow(row.setNumber, "weight", e.target.value)}
                    />
                  </td>
                )}
                <td>
                  <input
                    className="field"
                    placeholder={setTypePlaceholders(setType).reps}
                    value={row.reps}
                    inputMode="numeric"
                    onChange={(e) => updateRow(row.setNumber, "reps", e.target.value)}
                    onBlur={(e) => void commitRow(row.setNumber, "reps", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    className="field field--rpe"
                    placeholder={suggestedRpe !== null ? String(suggestedRpe) : "–"}
                    value={row.rpe}
                    inputMode="decimal"
                    onChange={(e) => updateRow(row.setNumber, "rpe", e.target.value)}
                    onBlur={(e) => void commitRow(row.setNumber, "rpe", e.target.value)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className={row.completed ? "check check--complete" : "check"}
                    title={row.completed ? "Done — tap to mark not done" : "Tap to mark this set done"}
                    onClick={() => void toggleCompleted(row.setNumber)}
                  >
                    ✓
                  </button>
                </td>
                <td>
                  <button type="button" className="set-table__remove" title="Remove set" onClick={() => void removeRow(row.setNumber)}>
                    ×
                  </button>
                </td>
              </tr>
              {restTimer?.setNumber === row.setNumber ? (
                <RestTimerBar
                  endsAt={restTimer.endsAt}
                  totalSeconds={restTimer.totalSeconds}
                  colSpan={SET_TABLE_COLUMNS}
                  onDone={() => setRestTimer(null)}
                />
              ) : (
                isRestEligible(row, rows[index + 1]) && (
                  <tr className="rest-row">
                    <td colSpan={SET_TABLE_COLUMNS}>
                      <RestDurationInput
                        seconds={row.restSeconds}
                        onChange={(seconds) => updateRowRest(row.setNumber, seconds)}
                      />
                    </td>
                  </tr>
                )
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <button type="button" className="link-button exercise-log-card__add-set" onClick={addRow}>
        + Add set
      </button>

      {showTrend && (
        <ProgressiveOverloadSheet
          exerciseName={name}
          canonicalLift={lift}
          onClose={() => setShowTrend(false)}
          onOpenDetail={() => {
            setShowTrend(false);
            setShowDetail(true);
          }}
        />
      )}
      {showDetail && (
        <ExerciseDetailSheet exerciseName={name} canonicalLift={lift} onClose={() => setShowDetail(false)} />
      )}
    </div>
  );
}
