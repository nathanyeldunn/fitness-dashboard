import type { Cell, Worksheet } from "exceljs";

/** Flattens an ExcelJS cell value (rich text, formula result, date, etc.) to plain text. */
export function cellText(cell: Cell | undefined): string | null {
  if (!cell) return null;
  const v = cell.value as unknown;
  if (v === null || v === undefined) return null;

  if (typeof v === "string") {
    const trimmed = v.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof v === "number") {
    // A percent-formatted numeric cell stores its value as a fraction (0.9
    // for "90%"); ExcelJS's cell.text doesn't apply number-format rendering,
    // so without this the raw fraction would leak into the parsed text.
    const percentFormatted = formatPercentCell(v, cell.numFmt);
    if (percentFormatted !== null) return percentFormatted;
    return String(v);
  }
  if (typeof v === "boolean") {
    return String(v);
  }
  if (v instanceof Date) {
    return v.toISOString();
  }
  if (typeof v === "object") {
    const obj = v as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      const joined = (obj.richText as Array<{ text?: string }>)
        .map((r) => r.text ?? "")
        .join("");
      const trimmed = joined.trim();
      return trimmed === "" ? null : trimmed;
    }
    if ("result" in obj) {
      return cellTextFromValue(obj.result);
    }
    if ("text" in obj && typeof obj.text === "string") {
      return obj.text.trim() === "" ? null : obj.text.trim();
    }
  }
  return null;
}

/** If numFmt is a percent format (e.g. "0%", "0.00%"), renders value as the displayed percent string. */
function formatPercentCell(value: number, numFmt: string | undefined): string | null {
  if (!numFmt || !numFmt.includes("%")) return null;
  const decimalsMatch = /0\.(0+)%/.exec(numFmt);
  const decimals = decimalsMatch ? decimalsMatch[1].length : 0;
  return `${(value * 100).toFixed(decimals)}%`;
}

function cellTextFromValue(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") {
    const trimmed = v.trim();
    return trimmed === "" ? null : trimmed;
  }
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString();
  return null;
}

/** Parses an ExcelJS merge range string like "B12:B17" into row/col bounds (1-based). */
export interface ParsedRange {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

const RANGE_RE = /^([A-Z]+)(\d+):([A-Z]+)(\d+)$/;

export function parseRange(range: string): ParsedRange | null {
  const m = RANGE_RE.exec(range);
  if (!m) return null;
  const [, colA, rowA, colB, rowB] = m;
  const a = colLetterToIndex(colA);
  const b = colLetterToIndex(colB);
  const r1 = parseInt(rowA, 10);
  const r2 = parseInt(rowB, 10);
  return {
    minRow: Math.min(r1, r2),
    maxRow: Math.max(r1, r2),
    minCol: Math.min(a, b),
    maxCol: Math.max(a, b),
  };
}

export function colLetterToIndex(letters: string): number {
  let idx = 0;
  for (const ch of letters) {
    idx = idx * 26 + (ch.charCodeAt(0) - 64);
  }
  return idx;
}

export function getMergeRanges(ws: Worksheet): ParsedRange[] {
  const merges = ws.model.merges ?? [];
  const out: ParsedRange[] = [];
  for (const m of merges) {
    const parsed = parseRange(m);
    if (parsed) out.push(parsed);
  }
  return out;
}
