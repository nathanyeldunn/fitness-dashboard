import { useEffect, useState } from "react";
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
import {
  CANONICAL_LIFTS,
  computeLoadFromPercent,
  detectCanonicalLift,
  epley1RM,
  LIFT_LABELS,
  roundToPlate,
  type CanonicalLift,
} from "../lib/lifts";
import { setTypePlaceholders, SET_TYPE_OPTIONS } from "../lib/setTypes";
import { ProgressiveOverloadSheet } from "./ProgressiveOverloadSheet";
import { ExerciseDetailSheet } from "./ExerciseDetailSheet";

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
}

/** Cycles a set's role — the only way to log a warm-up or mark a drop set. */
const NEXT_SET_ROLE: Record<PerformedSetRole, PerformedSetRole> = {
  working: "warmup",
  warmup: "dropSet",
  dropSet: "working",
};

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
      };
    }),
  );
  const [nextSetNumber, setNextSetNumber] = useState(initialCount + 1);
  const [isOneRepMaxTest, setIsOneRepMaxTest] = useState(exercise.isOneRepMaxTest);
  const [setType, setSetType] = useState<ExerciseSetType>(exercise.setType ?? "weightReps");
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

  useEffect(() => {
    let cancelled = false;
    void getLastPerformanceForExercise(name, exercise.dayId).then((result) => {
      if (!cancelled) setLastPerformance(result);
    });
    return () => {
      cancelled = true;
    };
  }, [name, exercise.dayId]);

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
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, [field]: value } : r)));
  }

  async function commitRow(setNumber: number, field: "weight" | "reps" | "rpe", value: string) {
    await upsertPerformedSet(exercise.id, setNumber, { [field]: value || null });
  }

  async function cycleSetRole(setNumber: number) {
    const row = rows.find((r) => r.setNumber === setNumber);
    if (!row) return;
    const next = NEXT_SET_ROLE[row.setRole];
    setRows((prev) => prev.map((r) => (r.setNumber === setNumber ? { ...r, setRole: next } : r)));
    await upsertPerformedSet(exercise.id, setNumber, { setRole: next });
  }

  function addRow() {
    setRows((prev) => [...prev, { setNumber: nextSetNumber, weight: "", reps: "", rpe: "", setRole: "working" }]);
    setNextSetNumber((n) => n + 1);
  }

  async function removeRow(setNumber: number) {
    setRows((prev) => prev.filter((r) => r.setNumber !== setNumber));
    await deletePerformedSet(exercise.id, setNumber);
  }

  const liveLoad =
    lift && planMax !== null && exercise.percent1RM ? computeLoadFromPercent(planMax, exercise.percent1RM) : null;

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
    await logTrainingMax(lift, calculatedMax, "epley", { planId, dayId: exercise.dayId, exerciseId: exercise.id });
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
        <input
          className="exercise-log-card__variation-input"
          placeholder="Variation (optional, e.g. Pause, Deficit)"
          value={variation}
          onChange={(e) => setVariation(e.target.value)}
          onBlur={(e) => void commitVariation(e.target.value)}
        />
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
        <label className="exercise-log-card__1rm-toggle">
          <input
            type="checkbox"
            checked={isOneRepMaxTest}
            onChange={(e) => void toggleOneRepMaxTest(e.target.checked)}
          />
          1RM test
        </label>
      </div>
      {exercise.notes && <p className="exercise-log-card__notes">{exercise.notes}</p>}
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
                  ? "Logged — will suggest this for your next plan's starting max"
                  : `Update ${LIFT_LABELS[lift]} training max to ${calculatedMax} lbs`}
              </button>
            </>
          )}
        </div>
      )}

      <button
        type="button"
        className="link-button exercise-log-card__prescribed-toggle"
        onClick={() => setShowPrescribed((v) => !v)}
      >
        {showPrescribed ? "Hide prescribed targets" : "Show prescribed targets"}
      </button>

      <div className="exercise-log-card__columns">
        {showPrescribed && (
          <div className="exercise-log-card__prescribed">
            <h4>Prescribed</h4>
            <dl>
              <dt>Warm-up sets</dt>
              <dd>{exercise.warmupSets ?? "—"}</dd>
              <dt>Working sets</dt>
              <dd>{exercise.workingSets ?? "—"}</dd>
              <dt>Reps</dt>
              <dd>{exercise.reps ?? "—"}</dd>
              <dt>Load</dt>
              <dd>{exercise.load ?? "—"}</dd>
              <dt>%1RM</dt>
              <dd>{exercise.percent1RM ?? "—"}</dd>
              {liveLoad && (
                <>
                  <dt>Calculated load</dt>
                  <dd>
                    {liveLoad.low === liveLoad.high ? `${liveLoad.low}` : `${liveLoad.low}–${liveLoad.high}`} lbs
                    <span className="muted"> (this plan's {planMax} lb {lift && LIFT_LABELS[lift]} max)</span>
                  </dd>
                </>
              )}
              <dt>RPE</dt>
              <dd>{exercise.rpe ?? "—"}</dd>
              <dt>Rest</dt>
              <dd>{exercise.rest ?? "—"}</dd>
            </dl>
          </div>
        )}

        <div className="exercise-log-card__performed">
          <h4>Performed</h4>
          {lastPerformance && (
            <div className="performed-rows__header">
              <span />
              <span>Prev</span>
              <span>{setTypePlaceholders(setType).weight}</span>
              <span>{setTypePlaceholders(setType).reps}</span>
              <span>RPE</span>
              <span />
            </div>
          )}
          <div className="performed-rows">
            {rows.map((row) => {
              const done = row.weight.trim() !== "" && row.reps.trim() !== "";
              return (
                <div className="performed-row" key={row.setNumber}>
                  <button
                    type="button"
                    className={`performed-row__badge performed-row__badge--${row.setRole}`}
                    title="Tap to cycle: working set → warm-up → drop set"
                    onClick={() => void cycleSetRole(row.setNumber)}
                  >
                    {setRoleBadgeLabel(row.setRole, row.setNumber)}
                  </button>
                  <span className="performed-row__previous">
                    {formatPreviousForSlot(lastPerformance, row.setNumber, setType)}
                  </span>
                  <input
                    className="performed-row__input"
                    placeholder={setTypePlaceholders(setType).weight}
                    value={row.weight}
                    onChange={(e) => updateRow(row.setNumber, "weight", e.target.value)}
                    onBlur={(e) => void commitRow(row.setNumber, "weight", e.target.value)}
                  />
                  <input
                    className="performed-row__input"
                    placeholder={setTypePlaceholders(setType).reps}
                    value={row.reps}
                    onChange={(e) => updateRow(row.setNumber, "reps", e.target.value)}
                    onBlur={(e) => void commitRow(row.setNumber, "reps", e.target.value)}
                  />
                  <input
                    className="performed-row__input performed-row__input--rpe"
                    placeholder="RPE"
                    value={row.rpe}
                    onChange={(e) => updateRow(row.setNumber, "rpe", e.target.value)}
                    onBlur={(e) => void commitRow(row.setNumber, "rpe", e.target.value)}
                  />
                  <span
                    className={done ? "performed-row__done performed-row__done--complete" : "performed-row__done"}
                    title={done ? "Logged" : "Not logged yet"}
                  >
                    ✓
                  </span>
                  <button type="button" className="link-button" onClick={() => void removeRow(row.setNumber)}>
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
          <div className="exercise-log-card__performed-actions">
            <button type="button" onClick={addRow}>
              Add set
            </button>
            <button
              type="button"
              className="link-button exercise-log-card__trend-link"
              onClick={() => setShowTrend(true)}
            >
              Strength Index
            </button>
          </div>
        </div>
      </div>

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
