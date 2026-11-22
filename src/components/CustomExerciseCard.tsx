import { Fragment, useEffect, useState } from "react";
import type { CustomExerciseRecord, ExerciseSetType, PerformedSetRecord, PerformedSetRole } from "../lib/db/schema";
import { deleteCustomExercise, updateCustomExercise } from "../lib/db/customWorkouts";
import { deletePerformedSet, upsertPerformedSet } from "../lib/db/performedSets";
import { getLatestTrainingMax, logTrainingMax } from "../lib/db/trainingMaxes";
import { getLastPerformanceBeforeDate, type LastPerformance } from "../lib/db/exerciseHistory";
import {
  CANONICAL_LIFTS,
  computeLoadFromPercent,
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
  exercise: CustomExerciseRecord;
  performedSets: PerformedSetRecord[];
  workoutDate: string;
  onChanged: () => void;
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
  if (setType === "timed") return s.weight ? `${s.reps || "—"}s (+${s.weight})` : `${s.reps || "—"}s`;
  if (setType === "repsOnly") return `${s.reps || "—"} reps`;
  if (setType === "assisted") return s.weight ? `${s.reps || "—"} reps (−${s.weight} assist)` : `${s.reps || "—"} reps`;
  return `${s.weight || "—"}${s.reps ? `x${s.reps}` : ""}`;
}

const PRESCRIBED_FIELDS = ["warmupSets", "workingSets", "reps", "load", "percent1RM", "rpe", "rest"] as const;
type PrescribedField = (typeof PRESCRIBED_FIELDS)[number];

export function CustomExerciseCard({ exercise, performedSets, workoutDate, onChanged }: Props) {
  const [name, setName] = useState(exercise.name);
  const [variation, setVariation] = useState(exercise.variation ?? "");
  const [setType, setSetType] = useState<ExerciseSetType>(exercise.setType);
  const [isOneRepMaxTest, setIsOneRepMaxTest] = useState(exercise.isOneRepMaxTest);
  const [lift, setLift] = useState<CanonicalLift | null>(exercise.canonicalLift);
  const [notes, setNotes] = useState(exercise.notes ?? "");

  const [prescribed, setPrescribed] = useState<Record<PrescribedField, string>>(() => ({
    warmupSets: exercise.warmupSets ?? "",
    workingSets: exercise.workingSets ?? "",
    reps: exercise.reps ?? "",
    load: exercise.load ?? "",
    percent1RM: exercise.percent1RM ?? "",
    rpe: exercise.rpe ?? "",
    rest: exercise.rest ?? "",
  }));
  const hasAnyPrescribed = PRESCRIBED_FIELDS.some((f) => prescribed[f].trim() !== "");
  const [showPrescribed, setShowPrescribed] = useState(hasAnyPrescribed);
  const defaultRestSeconds = parseRestSeconds(prescribed.rest) ?? DEFAULT_REST_SECONDS;

  const existingBySet = new Map(performedSets.map((p) => [p.setNumber, p]));
  const initialCount = Math.max(parseSetCount(exercise.workingSets), ...performedSets.map((p) => p.setNumber), 0) || 1;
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
        restSeconds: defaultRestSeconds,
      };
    }),
  );
  const [nextSetNumber, setNextSetNumber] = useState(initialCount + 1);

  const [planMax, setPlanMax] = useState<number | null>(null);
  const [maxApplied, setMaxApplied] = useState(false);
  const [lastPerformance, setLastPerformance] = useState<LastPerformance | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showTrend, setShowTrend] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [restTimer, setRestTimer] = useState<{ setNumber: number; endsAt: number; totalSeconds: number } | null>(
    null,
  );

  useEffect(() => {
    if (!lift) {
      setPlanMax(null);
      return;
    }
    let cancelled = false;
    void getLatestTrainingMax(lift).then((rec) => {
      if (!cancelled) setPlanMax(rec?.value ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [lift]);

  useEffect(() => {
    const trimmed = name.trim();
    if (!trimmed) {
      setLastPerformance(null);
      return;
    }
    let cancelled = false;
    void getLastPerformanceBeforeDate(trimmed, workoutDate, exercise.id).then((result) => {
      if (!cancelled) setLastPerformance(result);
    });
    return () => {
      cancelled = true;
    };
  }, [name, workoutDate, exercise.id]);

  function commitPrescribed(field: PrescribedField, value: string) {
    void updateCustomExercise(exercise.id, { [field]: value.trim() || null });
  }

  function commitVariation(value: string) {
    const trimmed = value.trim();
    setVariation(trimmed);
    void updateCustomExercise(exercise.id, { variation: trimmed || null });
  }

  function updateRow(setNumber: number, field: "weight" | "reps" | "rpe", value: string) {
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, [field]: value } : r)));
  }

  function updateRowRest(setNumber: number, seconds: number) {
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, restSeconds: seconds } : r)));
  }

  function commitRow(setNumber: number, field: "weight" | "reps" | "rpe", value: string) {
    void upsertPerformedSet(exercise.id, setNumber, { [field]: value || null });
  }

  function cycleSetRole(setNumber: number) {
    const row = rows.find((r) => r.setNumber === setNumber);
    if (!row) return;
    const next = NEXT_SET_ROLE[row.setRole];
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, setRole: next } : r)));
    void upsertPerformedSet(exercise.id, setNumber, { setRole: next });
  }

  function toggleCompleted(setNumber: number) {
    const index = rows.findIndex((r) => r.setNumber === setNumber);
    if (index === -1) return;
    const row = rows[index];
    const next = !row.completed;
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, completed: next } : r)));
    void upsertPerformedSet(exercise.id, setNumber, { completed: next });

    if (next && isRestEligible(row, rows[index + 1]) && row.restSeconds > 0) {
      setRestTimer({ setNumber, endsAt: Date.now() + row.restSeconds * 1000, totalSeconds: row.restSeconds });
    } else if (!next && restTimer?.setNumber === setNumber) {
      setRestTimer(null);
    }
  }

  function addRow() {
    setRows((prev) => [
      ...prev,
      {
        setNumber: nextSetNumber,
        weight: "",
        reps: "",
        rpe: "",
        setRole: "working",
        completed: false,
        restSeconds: defaultRestSeconds,
      },
    ]);
    setNextSetNumber((n) => n + 1);
  }

  function removeRow(setNumber: number) {
    setRows((prev) => prev.filter((r) => r.setNumber !== setNumber));
    void deletePerformedSet(exercise.id, setNumber);
    if (restTimer?.setNumber === setNumber) setRestTimer(null);
  }

  const liveLoad =
    lift && planMax !== null && prescribed.percent1RM.trim()
      ? computeLoadFromPercent(planMax, prescribed.percent1RM)
      : null;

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
    await logTrainingMax(lift, calculatedMax, "epley", { exerciseId: exercise.id });
    setMaxApplied(true);
  }

  const placeholders = setTypePlaceholders(setType);

  return (
    <div className="exercise-log-card">
      <div className="exercise-log-card__header">
        <input
          className="exercise-log-card__name-input"
          placeholder="Exercise name (e.g. Back Squat)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={(e) => void updateCustomExercise(exercise.id, { name: e.target.value.trim() })}
        />
        {name.trim() && (
          <button type="button" className="exercise-log-card__trend-chip" onClick={() => setShowTrend(true)}>
            <IconTrends width={13} height={13} /> Strength Index
          </button>
        )}
      </div>
      <div className="exercise-log-card__subrow">
        <input
          className="exercise-log-card__variation-input"
          placeholder="Variation (optional, e.g. Pause, Deficit)"
          value={variation}
          onChange={(e) => setVariation(e.target.value)}
          onBlur={(e) => commitVariation(e.target.value)}
        />
        <label className="exercise-log-card__set-type">
          Set type
          <select
            value={setType}
            onChange={(e) => {
              const value = e.target.value as ExerciseSetType;
              setSetType(value);
              void updateCustomExercise(exercise.id, { setType: value });
            }}
          >
            {SET_TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="exercise-log-card__1rm-toggle">
          <input
            type="checkbox"
            checked={isOneRepMaxTest}
            onChange={(e) => {
              setIsOneRepMaxTest(e.target.checked);
              void updateCustomExercise(exercise.id, { isOneRepMaxTest: e.target.checked });
            }}
          />
          1RM test
        </label>
      </div>

      <label className="exercise-log-card__lift-picker">
        Training max
        <select
          value={lift ?? "none"}
          onChange={(e) => {
            const value = e.target.value === "none" ? null : (e.target.value as CanonicalLift);
            setLift(value);
            void updateCustomExercise(exercise.id, { canonicalLift: value });
          }}
        >
          <option value="none">Not tied to a max</option>
          {CANONICAL_LIFTS.map((l) => (
            <option key={l} value={l}>
              {LIFT_LABELS[l]}
            </option>
          ))}
        </select>
        {lift && (
          <span className="muted">
            {planMax !== null ? `current: ${planMax} lbs` : "no max logged yet"}
          </span>
        )}
      </label>

      <textarea
        className="custom-exercise-card__notes"
        placeholder="Notes (optional)"
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={(e) => void updateCustomExercise(exercise.id, { notes: e.target.value.trim() || null })}
      />

      {isOneRepMaxTest && (
        <div className="exercise-log-card__1rm-hint">
          {!lift && <p>Pick a training max above so the Epley result knows which lift to update.</p>}
          {lift && calculatedMax === null && <p>Log a performed weight and reps below to calculate a 1RM (Epley).</p>}
          {lift && calculatedMax !== null && (
            <>
              <p>
                Calculated 1RM: <strong>{calculatedMax} lbs</strong> ({LIFT_LABELS[lift]})
                {planMax !== null && ` — current ${LIFT_LABELS[lift]} max is ${planMax} lbs`}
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
          {showPrescribed ? "Hide" : "Add"}
        </button>
      </div>

      {showPrescribed && (
        <div className="presc-grid presc-grid--editable">
          <div>
            <span className="k">Warm-up</span>
            <input
              className="v-input"
              value={prescribed.warmupSets}
              inputMode="numeric"
              onChange={(e) => setPrescribed((p) => ({ ...p, warmupSets: e.target.value }))}
              onBlur={(e) => commitPrescribed("warmupSets", e.target.value)}
            />
          </div>
          <div>
            <span className="k">Working</span>
            <input
              className="v-input"
              value={prescribed.workingSets}
              inputMode="numeric"
              onChange={(e) => setPrescribed((p) => ({ ...p, workingSets: e.target.value }))}
              onBlur={(e) => commitPrescribed("workingSets", e.target.value)}
            />
          </div>
          <div>
            <span className="k">Reps</span>
            <input
              className="v-input"
              value={prescribed.reps}
              onChange={(e) => setPrescribed((p) => ({ ...p, reps: e.target.value }))}
              onBlur={(e) => commitPrescribed("reps", e.target.value)}
            />
          </div>
          <div>
            <span className="k">Load</span>
            <input
              className="v-input"
              value={prescribed.load}
              inputMode="decimal"
              onChange={(e) => setPrescribed((p) => ({ ...p, load: e.target.value }))}
              onBlur={(e) => commitPrescribed("load", e.target.value)}
            />
          </div>
          <div>
            <span className="k">%1RM</span>
            <input
              className="v-input"
              value={prescribed.percent1RM}
              onChange={(e) => setPrescribed((p) => ({ ...p, percent1RM: e.target.value }))}
              onBlur={(e) => commitPrescribed("percent1RM", e.target.value)}
            />
          </div>
          <div>
            <span className="k">RPE</span>
            <input
              className="v-input"
              value={prescribed.rpe}
              onChange={(e) => setPrescribed((p) => ({ ...p, rpe: e.target.value }))}
              onBlur={(e) => commitPrescribed("rpe", e.target.value)}
            />
          </div>
          <div>
            <span className="k">Rest</span>
            <input
              className="v-input"
              value={prescribed.rest}
              onChange={(e) => setPrescribed((p) => ({ ...p, rest: e.target.value }))}
              onBlur={(e) => commitPrescribed("rest", e.target.value)}
            />
          </div>
          {liveLoad && (
            <div className="presc-grid__span2">
              <span className="k">Calculated load</span>
              <span className="v">
                {liveLoad.low === liveLoad.high ? `${liveLoad.low}` : `${liveLoad.low}–${liveLoad.high}`} lbs
                <span className="muted"> ({planMax} lb {lift && LIFT_LABELS[lift]} max)</span>
              </span>
            </div>
          )}
        </div>
      )}

      <table className="set-table">
        <thead>
          <tr>
            <th>Set</th>
            <th>Previous</th>
            {hasWeightColumn(setType) && <th>{placeholders.weight}</th>}
            <th>{placeholders.reps}</th>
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
                    onClick={() => cycleSetRole(row.setNumber)}
                  >
                    {setRoleBadgeLabel(row.setRole, row.setNumber)}
                  </button>
                </td>
                <td className="prev">{formatPreviousForSlot(lastPerformance, row.setNumber, setType)}</td>
                {hasWeightColumn(setType) && (
                <td>
                  <input
                    className="field"
                    placeholder={placeholders.weight}
                    value={row.weight}
                    inputMode="decimal"
                    onChange={(e) => updateRow(row.setNumber, "weight", e.target.value)}
                    onBlur={(e) => commitRow(row.setNumber, "weight", e.target.value)}
                  />
                </td>
                )}
                <td>
                  <input
                    className="field"
                    placeholder={placeholders.reps}
                    value={row.reps}
                    inputMode="numeric"
                    onChange={(e) => updateRow(row.setNumber, "reps", e.target.value)}
                    onBlur={(e) => commitRow(row.setNumber, "reps", e.target.value)}
                  />
                </td>
                <td>
                  <input
                    className="field field--rpe"
                    placeholder="–"
                    value={row.rpe}
                    inputMode="decimal"
                    onChange={(e) => updateRow(row.setNumber, "rpe", e.target.value)}
                    onBlur={(e) => commitRow(row.setNumber, "rpe", e.target.value)}
                  />
                </td>
                <td>
                  <button
                    type="button"
                    className={row.completed ? "check check--complete" : "check"}
                    title={row.completed ? "Done — tap to mark not done" : "Tap to mark this set done"}
                    onClick={() => toggleCompleted(row.setNumber)}
                  >
                    ✓
                  </button>
                </td>
                <td>
                  <button type="button" className="set-table__remove" title="Remove set" onClick={() => removeRow(row.setNumber)}>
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

      {showTrend && name.trim() && (
        <ProgressiveOverloadSheet
          exerciseName={name.trim()}
          canonicalLift={lift}
          onClose={() => setShowTrend(false)}
          onOpenDetail={() => {
            setShowTrend(false);
            setShowDetail(true);
          }}
        />
      )}
      {showDetail && name.trim() && (
        <ExerciseDetailSheet exerciseName={name.trim()} canonicalLift={lift} onClose={() => setShowDetail(false)} />
      )}

      <div className="custom-exercise-card__footer">
        {confirmDelete ? (
          <span className="scheduled-plan-row__confirm">
            Delete this exercise?
            <button
              type="button"
              className="destructive"
              onClick={() => {
                void deleteCustomExercise(exercise.id).then(onChanged);
              }}
            >
              Confirm
            </button>
            <button type="button" className="link-button" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" className="link-button" onClick={() => setConfirmDelete(true)}>
            Delete exercise
          </button>
        )}
      </div>
    </div>
  );
}
