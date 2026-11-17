/**
 * Auto-progression: suggests next session's load for an exercise from its last
 * logged sessions. Pure — no DB or UI imports — so every rule here is unit
 * tested in progression.test.ts. All loads are in lbs (the app has no kg mode).
 *
 * Two methods, chosen per exercise:
 *  - "rpe":    e1RM from the top set — the heaviest working set, and among sets
 *              at that weight the final one (so a heavy top set beats lighter
 *              back-offs, and in straight sets the last, hardest set counts).
 *              Smoothed over recent sessions, solved back for the prescribed
 *              reps @ RPE. Capped at +5%/session.
 *  - "double": rep-range double progression gated on the final set's RPE.
 */

export type ProgressionMethod = "rpe" | "double";

export const DEFAULT_INCREMENT_LBS = 5;
export const MAX_INCREASE_PCT = 0.05;
export const SMOOTHING_SESSIONS = 3;
/** Above this many reps the Epley-style estimate gets noticeably less reliable. */
const E1RM_RELIABLE_REPS = 12;

export interface LoggedSet {
  weight: number;
  reps: number;
  /** Null when the set was logged without an RPE. */
  rpe: number | null;
}

/** One past session's usable working sets, in set order. */
export interface HistorySession {
  date: string;
  sets: LoggedSet[];
}

export interface Prescription {
  /** Free text from the plan, e.g. "8-12", "6", "AMRAP". */
  repsText: string | null;
  /** Free text from the plan, e.g. "8", "8-9". */
  rpeText: string | null;
  /** Free text from the plan, e.g. "135", "RPE-based". */
  loadText: string | null;
}

export interface Suggestion {
  method: ProgressionMethod;
  /** Null when there's nothing to suggest (no history and the plan gives no numeric load). */
  weight: number | null;
  reps: number | null;
  rpe: number | null;
  source: "history" | "plan";
  /** Human-readable lines showing how the number was derived. */
  derivation: string[];
  /** Things worth double-checking, e.g. an assumed RPE. */
  flags: string[];
}

// ---------------------------------------------------------------- parsing

function parseNumber(value: string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : null;
}

/** "8-12" -> {8,12}; "6" -> {6,6}; "AMRAP" / empty -> null. */
export function parseRepRange(text: string | null): { low: number; high: number } | null {
  if (!text) return null;
  const nums = text.match(/\d+(\.\d+)?/g)?.map(Number);
  if (!nums || nums.length === 0) return null;
  return { low: Math.min(...nums), high: Math.max(...nums) };
}

/** "8" -> 8; "8-9" -> 8.5 (midpoint); anything non-numeric -> null. */
export function parsePrescribedRpe(text: string | null): number | null {
  if (!text) return null;
  const nums = text.match(/\d+(\.\d+)?/g)?.map(Number);
  if (!nums || nums.length === 0) return null;
  const rpe = (Math.min(...nums) + Math.max(...nums)) / 2;
  return rpe >= 0 && rpe <= 10 ? rpe : null;
}

/** Only a plain number counts ("135", "135 lbs"); "RPE-based" and ranges don't. */
export function parsePrescribedLoad(text: string | null): number | null {
  if (!text) return null;
  const match = /^\s*(\d+(\.\d+)?)\s*(lbs?|pounds)?\s*$/i.exec(text);
  return match ? Number(match[1]) : null;
}

/** Shape of a stored performed set — a structural subset, so this module needs no DB types. */
export interface PerformedSetLike {
  weight: string | null;
  reps: string | null;
  rpe: string | null;
  setNumber: number;
  setRole?: "warmup" | "working" | "dropSet";
  completed?: boolean;
}

/**
 * Turns one session's stored sets into usable working sets: drops warm-ups,
 * sets never ticked done, and sets without a positive weight and rep count.
 * Missing `setRole` / `completed` (older records) read as working / done,
 * matching the rest of the app.
 */
export function toHistorySession(date: string, records: PerformedSetLike[]): HistorySession | null {
  const sets: LoggedSet[] = [];
  for (const r of [...records].sort((a, b) => a.setNumber - b.setNumber)) {
    if ((r.setRole ?? "working") === "warmup") continue;
    if (!(r.completed ?? true)) continue;
    const weight = parseNumber(r.weight);
    const reps = parseNumber(r.reps);
    if (weight === null || weight <= 0 || reps === null || reps <= 0) continue;
    const rpe = parseNumber(r.rpe);
    sets.push({ weight, reps, rpe: rpe !== null && rpe >= 0 && rpe <= 10 ? rpe : null });
  }
  return sets.length > 0 ? { date, sets } : null;
}

// ---------------------------------------------------------------- math

/** e1RM = weight * (1 + (reps + RIR) / 30), RIR = 10 - RPE. */
export function e1RM(weight: number, reps: number, rpe: number): number {
  return weight * (1 + (reps + (10 - rpe)) / 30);
}

/** Inverse of e1RM: the weight that makes `reps` @ `rpe` equal the given e1RM. */
export function weightForTarget(estimated1RM: number, reps: number, rpe: number): number {
  return estimated1RM / (1 + (reps + (10 - rpe)) / 30);
}

function clean(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function roundToIncrement(value: number, increment: number): number {
  if (increment <= 0) return clean(value);
  return clean(Math.round(value / increment) * increment);
}

function floorToIncrement(value: number, increment: number): number {
  if (increment <= 0) return clean(value);
  return clean(Math.floor(value / increment + 1e-9) * increment);
}

function fmt(n: number): string {
  return String(Math.round(n * 10) / 10);
}

// ---------------------------------------------------------------- method defaults

const COMPOUND = /squat|bench|deadlift|press|row|lunge|pull-?up|chin-?up|dip|rdl|hip thrust|good ?morning/i;
const NOT_BARBELL_OR_DUMBBELL = /cable|machine|smith|pulldown|pushdown|fly|flye|curl|extension|raise|kickback|crunch|pec deck|leg press|hack/i;

/**
 * Default method when the user hasn't chosen one: RPE-based for barbell /
 * dumbbell compounds at up to ~10 reps, double progression for everything else.
 * Only a starting point — the per-exercise toggle always wins.
 */
export function defaultMethodFor(exerciseName: string, repsText: string | null): ProgressionMethod {
  const range = parseRepRange(repsText);
  if (range && range.low > 10) return "double";
  if (NOT_BARBELL_OR_DUMBBELL.test(exerciseName)) return "double";
  return COMPOUND.test(exerciseName) ? "rpe" : "double";
}

// ---------------------------------------------------------------- suggestions

interface Input {
  method: ProgressionMethod;
  /** Newest session first. Already filtered to usable working sets (see toHistorySession). */
  history: HistorySession[];
  prescription: Prescription;
  increment?: number;
}

/** Plan fallback / no-history result: the plan's own numeric load, if it has one. */
function planFallback(method: ProgressionMethod, p: Prescription, reason: string): Suggestion {
  const range = parseRepRange(p.repsText);
  return {
    method,
    weight: parsePrescribedLoad(p.loadText),
    reps: range?.low ?? null,
    rpe: parsePrescribedRpe(p.rpeText),
    source: "plan",
    derivation: [reason, "Using the plan's prescribed target."],
    flags: [],
  };
}

export function suggestNext(input: Input): Suggestion {
  const history = input.history.filter((s) => s.sets.length > 0);
  if (history.length === 0) {
    return planFallback(input.method, input.prescription, "No completed history for this exercise.");
  }
  const increment = input.increment ?? DEFAULT_INCREMENT_LBS;
  return input.method === "rpe"
    ? suggestRpeBased(history, input.prescription, increment)
    : suggestDouble(history, input.prescription, increment);
}

function suggestRpeBased(history: HistorySession[], p: Prescription, increment: number): Suggestion {
  const prescribedRpe = parsePrescribedRpe(p.rpeText);
  const flags: string[] = [];
  const derivation: string[] = [];

  interface SessionBest {
    date: string;
    set: LoggedSet;
    rpeUsed: number;
    value: number;
  }
  const bests: SessionBest[] = [];

  for (const session of history) {
    // Top set = heaviest working set; ties go to the later (final) set.
    let topSet: LoggedSet | null = null;
    for (const set of session.sets) {
      if (topSet === null || set.weight >= topSet.weight) topSet = set;
    }
    let best: SessionBest | null = null;
    let assumed = false;
    if (topSet) {
      const rpeUsed = topSet.rpe ?? prescribedRpe;
      if (rpeUsed !== null) {
        best = { date: session.date, set: topSet, rpeUsed, value: e1RM(topSet.weight, topSet.reps, rpeUsed) };
        assumed = topSet.rpe === null;
      }
    }
    if (best) {
      bests.push(best);
      if (assumed) flags.push(`${session.date}: no RPE logged on the top set, assumed the prescribed RPE ${fmt(best.rpeUsed)}.`);
    }
  }

  if (bests.length === 0) {
    return planFallback("rpe", p, "History has no RPE and the plan has no RPE to assume.");
  }

  const used = bests.slice(0, SMOOTHING_SESSIONS);
  const latest = used[0];
  for (const b of used) {
    derivation.push(
      `${b.date}: top set ${fmt(b.set.weight)} x ${b.set.reps} @ RPE ${fmt(b.rpeUsed)} -> e1RM ${fmt(b.value)}`,
    );
    if (b.set.reps > E1RM_RELIABLE_REPS) flags.push(`${b.date}: ${b.set.reps} reps is high, so the e1RM is less reliable.`);
  }
  const smoothed = used.reduce((sum, b) => sum + b.value, 0) / used.length;
  if (used.length > 1) derivation.push(`Average e1RM over the last ${used.length} sessions: ${fmt(smoothed)}`);

  const range = parseRepRange(p.repsText);
  const targetReps = range?.low ?? latest.set.reps;
  let targetRpe = prescribedRpe;
  if (targetRpe === null) {
    targetRpe = latest.rpeUsed;
    flags.push(`The plan gives no RPE, so targeting last session's RPE ${fmt(targetRpe)}.`);
  }

  const raw = weightForTarget(smoothed, targetReps, targetRpe);
  derivation.push(`Weight for ${targetReps} @ RPE ${fmt(targetRpe)}: ${fmt(raw)}`);

  const ceiling = latest.set.weight * (1 + MAX_INCREASE_PCT);
  let weight = roundToIncrement(Math.min(raw, ceiling), increment);
  if (raw > ceiling) {
    if (weight > ceiling) weight = floorToIncrement(ceiling, increment);
    derivation.push(`Capped at +${MAX_INCREASE_PCT * 100}% over last session's ${fmt(latest.set.weight)} (max ${fmt(ceiling)}).`);
  }
  derivation.push(`Rounded to ${fmt(increment)} lb: ${fmt(weight)}`);

  return { method: "rpe", weight, reps: targetReps, rpe: targetRpe, source: "history", derivation, flags };
}

function suggestDouble(history: HistorySession[], p: Prescription, increment: number): Suggestion {
  const range = parseRepRange(p.repsText);
  if (!range) {
    return planFallback("double", p, "The plan has no rep range to progress within.");
  }
  const prescribedRpe = parsePrescribedRpe(p.rpeText);
  const flags: string[] = [];
  const last = history[0];
  const finalSet = last.sets[last.sets.length - 1];
  const lastWeight = finalSet.weight;
  const minReps = Math.min(...last.sets.map((s) => s.reps));
  const allAtTop = last.sets.every((s) => s.reps >= range.high);

  const derivation = [
    `${last.date}: ${last.sets.map((s) => `${fmt(s.weight)} x ${s.reps}`).join(", ")}`,
    `Rep range ${range.low}-${range.high}${prescribedRpe !== null ? `, prescribed RPE ${fmt(prescribedRpe)}` : ""}.`,
  ];

  let finalRpe = finalSet.rpe;
  if (finalRpe === null && prescribedRpe !== null) {
    finalRpe = prescribedRpe;
    flags.push(`${last.date}: no RPE logged on the final set, assumed the prescribed RPE ${fmt(prescribedRpe)}.`);
  }
  if (prescribedRpe === null) flags.push("The plan gives no RPE, so progression isn't gated on effort.");

  const result = (weight: number, reps: number, why: string): Suggestion => {
    derivation.push(why);
    return { method: "double", weight, reps, rpe: prescribedRpe, source: "history", derivation, flags };
  };

  if (finalRpe !== null && prescribedRpe !== null && finalRpe > prescribedRpe) {
    return result(
      lastWeight,
      Math.min(Math.max(minReps, range.low), range.high),
      `Final set was RPE ${fmt(finalRpe)}, above the prescribed ${fmt(prescribedRpe)}: repeat the same weight and reps.`,
    );
  }
  if (allAtTop) {
    return result(
      clean(lastWeight + increment),
      range.low,
      `Every set hit ${range.high} reps: add ${fmt(increment)} lb and restart at ${range.low}.`,
    );
  }
  return result(
    lastWeight,
    Math.min(range.high, Math.max(minReps + 1, range.low)),
    `Not every set reached ${range.high}: keep ${fmt(lastWeight)} and aim for +1 rep (weakest set was ${minReps}).`,
  );
}
