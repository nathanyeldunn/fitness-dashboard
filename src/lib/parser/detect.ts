import type { Workbook, Worksheet } from "exceljs";
import { cellText, getMergeRanges, type ParsedRange } from "./cellUtils";
import {
  FIELD_PATTERNS,
  MIN_MATCHED_FIELDS,
  ONE_REP_TEST_PATTERN,
  REST_DAY_PATTERN,
  WEEK_DESCRIPTOR_PATTERN,
} from "./headerPatterns";
import type {
  ColumnMap,
  DayProposal,
  ExerciseRowProposal,
  FlaggedBlock,
  SheetProposal,
  WeekProposal,
  WorkbookProposal,
} from "./types";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

interface HeaderCandidate {
  row: number;
  columnMap: ColumnMap;
  labelCol: number;
  lastDataCol: number;
  labelText: string | null;
}

const HEADER_SCAN_MAX_COL = 60;

function findHeaderCandidates(ws: Worksheet): HeaderCandidate[] {
  const candidates: HeaderCandidate[] = [];
  const maxRow = ws.rowCount;
  const maxCol = Math.min(HEADER_SCAN_MAX_COL, ws.columnCount || HEADER_SCAN_MAX_COL);

  for (let row = 1; row <= maxRow; row++) {
    const columnMap: ColumnMap = {};
    for (let col = 1; col <= maxCol; col++) {
      const text = cellText(ws.getCell(row, col));
      if (!text) continue;
      for (const { key, pattern } of FIELD_PATTERNS) {
        if (columnMap[key] !== undefined) continue;
        if (pattern.test(text)) {
          columnMap[key] = col;
          break;
        }
      }
    }
    const matchedCount = Object.keys(columnMap).length;
    if (columnMap.exercise !== undefined && matchedCount >= MIN_MATCHED_FIELDS) {
      const lastDataCol = Math.max(...Object.values(columnMap).filter((v): v is number => v !== undefined));
      const labelCol = columnMap.exercise - 1;
      const labelText = labelCol >= 1 ? cellText(ws.getCell(row, labelCol)) : null;
      candidates.push({ row, columnMap, labelCol, lastDataCol, labelText });
    }
  }
  return candidates;
}

interface MergeIndex {
  byMinRow: Map<number, ParsedRange[]>;
}

function indexMerges(merges: ParsedRange[]): MergeIndex {
  const byMinRow = new Map<number, ParsedRange[]>();
  for (const m of merges) {
    const list = byMinRow.get(m.minRow) ?? [];
    list.push(m);
    byMinRow.set(m.minRow, list);
  }
  return { byMinRow };
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})T/;

/**
 * Excel autocorrects a typed rep range like "8-10" into a date (Aug 10) when
 * the cell isn't formatted as text. The reps column should never legitimately
 * contain a date, so a value in that shape is decoded back to "month-day"
 * rather than surfaced as a corrupted ISO string.
 */
function decodeAutocorrectedRepsDate(value: string | null): string | null {
  if (!value) return value;
  const m = ISO_DATE_RE.exec(value);
  if (!m) return value;
  const month = parseInt(m[2], 10);
  const day = parseInt(m[3], 10);
  return `${month}-${day}`;
}

export function buildExerciseRows(
  ws: Worksheet,
  startRow: number,
  endRow: number,
  columnMap: ColumnMap,
): ExerciseRowProposal[] {
  const rows: ExerciseRowProposal[] = [];
  for (let row = startRow; row <= endRow; row++) {
    const exercise = columnMap.exercise ? cellText(ws.getCell(row, columnMap.exercise)) : null;
    if (!exercise) continue;
    rows.push({
      row,
      exercise,
      warmupSets: columnMap.warmupSets ? cellText(ws.getCell(row, columnMap.warmupSets)) : null,
      workingSets: columnMap.workingSets ? cellText(ws.getCell(row, columnMap.workingSets)) : null,
      reps: columnMap.reps ? decodeAutocorrectedRepsDate(cellText(ws.getCell(row, columnMap.reps))) : null,
      load: columnMap.load ? cellText(ws.getCell(row, columnMap.load)) : null,
      percent1RM: columnMap.percent1RM ? cellText(ws.getCell(row, columnMap.percent1RM)) : null,
      rpe: columnMap.rpe ? cellText(ws.getCell(row, columnMap.rpe)) : null,
      rest: columnMap.rest ? cellText(ws.getCell(row, columnMap.rest)) : null,
      notes: columnMap.notes ? cellText(ws.getCell(row, columnMap.notes)) : null,
      isOneRepMaxTest: false,
    });
  }
  return rows;
}

/**
 * When a day's label looks like a 1RM test ("Squat test", "Deadlift test", …),
 * guess which exercise row is the actual tested lift by matching the label's
 * lift name against exercise names. This only sets an initial default —
 * marking a 1RM test is confirmed later, live, in the workout log, not here.
 */
function suggestOneRepMaxExercise(label: string, exercises: ExerciseRowProposal[]): void {
  if (exercises.length === 0) return;
  const keyword = label.replace(/\btest\b/gi, "").trim().toLowerCase();

  let idx = -1;
  if (keyword) {
    idx = exercises.findIndex((e) => {
      const name = e.exercise.toLowerCase();
      if (name.includes(keyword)) return true;
      if (keyword === "ohp" && name.includes("overhead press")) return true;
      if (keyword.includes("overhead") && name.includes("ohp")) return true;
      return false;
    });
  }

  if (idx < 0) idx = 0;
  exercises[idx] = { ...exercises[idx], isOneRepMaxTest: true };
}

interface DetectWeekResult {
  week: WeekProposal;
  /** A "___ Week: ..." banner found at the very end of this week's range, to be attached to the next week's heading. */
  descriptorForNextWeek: string | null;
}

function detectWeek(
  ws: Worksheet,
  header: HeaderCandidate,
  weekEndRow: number,
  mergeIndex: MergeIndex,
): DetectWeekResult {
  const startRow = header.row + 1;
  const { labelCol, lastDataCol, columnMap } = header;
  const days: DayProposal[] = [];
  const flaggedBlocks: FlaggedBlock[] = [];
  let currentWeekDescription: string | null = null;
  let descriptorForNextWeek: string | null = null;

  const isColumnDayMerge = (m: ParsedRange) =>
    m.minCol === labelCol && m.maxCol === labelCol && m.minRow >= startRow && m.maxRow <= weekEndRow;
  const isFullWidthMerge = (m: ParsedRange) =>
    m.minCol === labelCol && m.maxCol >= lastDataCol && m.minRow === m.maxRow && m.minRow >= startRow && m.maxRow <= weekEndRow;

  let row = startRow;
  while (row <= weekEndRow) {
    const mergesHere = mergeIndex.byMinRow.get(row) ?? [];
    const fullWidth = mergesHere.find(isFullWidthMerge);
    if (fullWidth) {
      const text = (cellText(ws.getCell(row, labelCol)) ?? "").trim();
      if (text === "") {
        // Blank full-width row — a purely visual divider (e.g. a spacer row
        // right after "REST DAY"), not something that needs review.
      } else if (REST_DAY_PATTERN.test(text)) {
        days.push({
          id: nextId("day"),
          label: text,
          kind: "rest",
          startRow: fullWidth.minRow,
          endRow: fullWidth.maxRow,
          confidence: "high",
          confidenceNotes: [],
          exercises: [],
          included: true,
        });
      } else if (WEEK_DESCRIPTOR_PATTERN.test(text)) {
        // A "Semi-deload Week: ..." style banner. If nothing's been added to
        // this week yet, it's describing THIS week; if it's the last thing
        // in this week's range, it's a heads-up about the week that follows.
        if (days.length === 0 && flaggedBlocks.length === 0) {
          currentWeekDescription = text;
        } else if (fullWidth.maxRow === weekEndRow) {
          descriptorForNextWeek = text;
        } else {
          flaggedBlocks.push({
            id: nextId("flag"),
            startRow: fullWidth.minRow,
            endRow: fullWidth.maxRow,
            rawText: text,
            reason: "Looks like a week description, but its position was ambiguous — review before importing.",
          });
        }
      } else {
        flaggedBlocks.push({
          id: nextId("flag"),
          startRow: fullWidth.minRow,
          endRow: fullWidth.maxRow,
          rawText: text,
          reason: "Full-width row not recognized as a rest day — review before importing.",
        });
      }
      row = fullWidth.maxRow + 1;
      continue;
    }

    const columnMerge = mergesHere.find(isColumnDayMerge);
    if (columnMerge) {
      const label = cellText(ws.getCell(row, labelCol)) ?? `Day (row ${row})`;
      const exercises = buildExerciseRows(ws, columnMerge.minRow, columnMerge.maxRow, columnMap);
      const confidenceNotes = exercises.length > 0 ? [] : ["No exercise rows found in this block."];
      if (ONE_REP_TEST_PATTERN.test(label)) {
        suggestOneRepMaxExercise(label, exercises);
      }
      days.push({
        id: nextId("day"),
        label,
        kind: "training",
        startRow: columnMerge.minRow,
        endRow: columnMerge.maxRow,
        confidence: exercises.length > 0 ? "high" : "low",
        confidenceNotes,
        exercises,
        included: true,
      });
      row = columnMerge.maxRow + 1;
      continue;
    }

    const labelVal = cellText(ws.getCell(row, labelCol));
    if (labelVal) {
      let end = weekEndRow;
      for (let r = row + 1; r <= weekEndRow; r++) {
        const rMerges = mergeIndex.byMinRow.get(r) ?? [];
        if (rMerges.some((m) => isFullWidthMerge(m) || isColumnDayMerge(m))) {
          end = r - 1;
          break;
        }
        const v = cellText(ws.getCell(r, labelCol));
        if (v) {
          end = r - 1;
          break;
        }
      }
      const exercises = buildExerciseRows(ws, row, end, columnMap);
      const confidenceNotes = ["Day label wasn't a merged cell — boundaries were inferred, please double-check."];
      if (ONE_REP_TEST_PATTERN.test(labelVal)) {
        suggestOneRepMaxExercise(labelVal, exercises);
      }
      days.push({
        id: nextId("day"),
        label: labelVal,
        kind: "training",
        startRow: row,
        endRow: end,
        confidence: "low",
        confidenceNotes,
        exercises,
        included: true,
      });
      row = end + 1;
      continue;
    }

    // Empty label cell not covered by any merge — check for orphaned exercise data.
    const exerciseHere = columnMap.exercise ? cellText(ws.getCell(row, columnMap.exercise)) : null;
    if (exerciseHere) {
      flaggedBlocks.push({
        id: nextId("flag"),
        startRow: row,
        endRow: row,
        rawText: exerciseHere,
        reason: "Exercise data found without a day label above it — review before importing.",
      });
    }
    row += 1;
  }

  return {
    week: {
      id: nextId("week"),
      label: header.labelText ?? `Block starting row ${header.row}`,
      description: currentWeekDescription,
      headerRow: header.row,
      startRow,
      endRow: weekEndRow,
      columnMap,
      labelLooksLikeWeek: /week/i.test(header.labelText ?? ""),
      days,
      flaggedBlocks,
    },
    descriptorForNextWeek,
  };
}

function guessPlanName(ws: Worksheet, firstHeaderRow: number, fallback: string): string {
  for (let row = 1; row < firstHeaderRow; row++) {
    for (let col = 1; col <= 20; col++) {
      const text = cellText(ws.getCell(row, col));
      if (text && text.length > 8) return text;
    }
  }
  return fallback;
}

function detectSheet(ws: Worksheet, fallbackName: string): SheetProposal {
  const merges = getMergeRanges(ws);
  const mergeIndex = indexMerges(merges);
  const headers = findHeaderCandidates(ws);

  const weeks: WeekProposal[] = [];
  let pendingDescription: string | null = null;
  for (let i = 0; i < headers.length; i++) {
    const header = headers[i];
    // For the last header in the sheet there's no next header to stop at, so the
    // week's range must extend through the sheet's actual last row, not stop one
    // short of it (ws.rowCount itself is the last used row, not one past it).
    const nextHeaderRow = i + 1 < headers.length ? headers[i + 1].row : ws.rowCount + 1;
    const weekEndRow = nextHeaderRow - 1;
    const { week, descriptorForNextWeek } = detectWeek(ws, header, weekEndRow, mergeIndex);
    if (pendingDescription && !week.description) week.description = pendingDescription;
    weeks.push(week);
    pendingDescription = descriptorForNextWeek;
  }

  // Anything outside every week's [startRow, endRow] range, with meaningful
  // multi-column merged text, gets surfaced rather than silently dropped —
  // except content before the very first detected week's header, which is
  // sheet setup (title, units toggle, 1RM-calculator instructions), not
  // training data, and isn't useful to flag for review.
  const firstHeaderRow = headers.length > 0 ? headers[0].row : 0;
  const coveredRanges = weeks.map((w) => ({ start: w.headerRow, end: w.endRow }));
  const isCovered = (row: number) => coveredRanges.some((r) => row >= r.start && row <= r.end);
  const unassignedBlocks: FlaggedBlock[] = [];
  for (const m of merges) {
    if (m.maxCol - m.minCol < 1) continue; // skip single-column/tiny merges (titles handled separately)
    if (m.minRow < firstHeaderRow) continue;
    if (isCovered(m.minRow)) continue;
    const text = cellText(ws.getCell(m.minRow, m.minCol));
    if (!text || text.length < 4) continue;
    unassignedBlocks.push({
      id: nextId("flag"),
      startRow: m.minRow,
      endRow: m.maxRow,
      rawText: text,
      reason: "Outside any detected week — not imported unless you take action.",
    });
  }

  const planNameGuess = headers.length > 0 ? guessPlanName(ws, headers[0].row, fallbackName) : fallbackName;

  return { sheetName: ws.name, planNameGuess, weeks, unassignedBlocks };
}

export function detectWorkbook(workbook: Workbook, fileName: string): WorkbookProposal {
  const fallbackName = fileName.replace(/\.[^.]+$/, "");
  const sheets: SheetProposal[] = [];
  workbook.eachSheet((ws) => {
    sheets.push(detectSheet(ws, fallbackName));
  });
  return { fileName, sheets };
}
