import type { FieldKey } from "./types";

// Order matters only for readability; matching is independent per field.
export const FIELD_PATTERNS: Array<{ key: FieldKey; pattern: RegExp }> = [
  { key: "exercise", pattern: /^exercise$/i },
  { key: "warmupSets", pattern: /warm.?up\s*sets/i },
  { key: "workingSets", pattern: /working\s*sets/i },
  { key: "reps", pattern: /^reps$/i },
  { key: "load", pattern: /^load\b/i },
  { key: "percent1RM", pattern: /1\s*rm/i },
  { key: "rpe", pattern: /^rpe$/i },
  { key: "rest", pattern: /^rest$/i },
  { key: "notes", pattern: /^notes$/i },
];

export const REST_DAY_PATTERN = /rest\s*day/i;

export const ONE_REP_TEST_PATTERN = /\btest\b/i;

/**
 * Matches short "___ Week: description" banners like "Semi-deload Week: Avoid
 * failure..." — these describe an adjacent week and get folded into that
 * week's heading rather than flagged as a review item. Requires "week" to
 * appear before the colon so substantive blocks like "MAX TESTING OPTION A:
 * Important! Choose either Week 10A..." (colon comes first) don't match.
 */
export const WEEK_DESCRIPTOR_PATTERN = /^[^:]{0,60}\bweek\b[^:]{0,60}:/i;

/** A header row must match "exercise" plus at least this many other fields. */
export const MIN_MATCHED_FIELDS = 4;
