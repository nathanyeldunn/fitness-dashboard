// Proposal types: what the detector produces from a raw workbook, before the
// user has confirmed anything. Nothing in this file is ever written to storage
// directly — see src/lib/db/schema.ts for the confirmed data model.

export type FieldKey =
  | "exercise"
  | "warmupSets"
  | "workingSets"
  | "reps"
  | "load"
  | "percent1RM"
  | "rpe"
  | "rest"
  | "notes";

export type ColumnMap = Partial<Record<FieldKey, number>>;

export interface ExerciseRowProposal {
  row: number;
  exercise: string;
  warmupSets: string | null;
  workingSets: string | null;
  reps: string | null;
  load: string | null;
  percent1RM: string | null;
  rpe: string | null;
  rest: string | null;
  notes: string | null;
  /**
   * Whether this specific exercise is a 1RM test for this training block.
   * Every exercise on every day is markable — not just days whose label
   * looks like "Squat test". The detector pre-checks this as a suggestion
   * on days that do look like a test day; the user has final say.
   */
  isOneRepMaxTest: boolean;
}

export type DayConfidence = "high" | "low";

export interface DayProposal {
  id: string;
  label: string;
  kind: "training" | "rest";
  startRow: number;
  endRow: number;
  confidence: DayConfidence;
  confidenceNotes: string[];
  exercises: ExerciseRowProposal[];
  /** User-editable at confirm time; defaults mirror the detected values above. */
  included: boolean;
}

export interface FlaggedBlock {
  id: string;
  startRow: number;
  endRow: number;
  rawText: string;
  reason: string;
}

export interface WeekProposal {
  id: string;
  label: string;
  /** A short banner describing this week (e.g. "Semi-deload Week: Avoid failure..."), folded in from an adjacent full-width row rather than shown as a flagged item. */
  description: string | null;
  headerRow: number;
  startRow: number;
  endRow: number;
  columnMap: ColumnMap;
  labelLooksLikeWeek: boolean;
  days: DayProposal[];
  flaggedBlocks: FlaggedBlock[];
}

export interface SheetProposal {
  sheetName: string;
  planNameGuess: string;
  weeks: WeekProposal[];
  /** Merges/rows that fell outside every detected week's range. */
  unassignedBlocks: FlaggedBlock[];
}

export interface WorkbookProposal {
  fileName: string;
  sheets: SheetProposal[];
}
