/** Used to seed the rest-timer duration when there's no prescribed rest to parse (e.g. a from-scratch exercise). */
export const DEFAULT_REST_SECONDS = 90;

/**
 * Parses a prescribed rest string into seconds. Handles the formats actually
 * seen in imported plans and manual entry: "M:SS" (e.g. "3:00"), a plain
 * "90s"/"90 sec", a single "2min"/"2 min", and a range like "2-3min" (uses the
 * upper bound — rest at least that long rather than cutting it short). Null
 * for anything else, so no timer starts rather than guessing.
 */
export function parseRestSeconds(text: string | null | undefined): number | null {
  if (!text) return null;
  const trimmed = text.trim();

  const mmss = /^(\d{1,2}):([0-5]?\d)$/.exec(trimmed);
  if (mmss) return parseInt(mmss[1], 10) * 60 + parseInt(mmss[2], 10);

  const range = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)\s*min/i.exec(trimmed);
  if (range) return Math.round(parseFloat(range[2]) * 60);

  const minutes = /^(\d+(?:\.\d+)?)\s*min/i.exec(trimmed);
  if (minutes) return Math.round(parseFloat(minutes[1]) * 60);

  const seconds = /^(\d+(?:\.\d+)?)\s*s(ec)?$/i.exec(trimmed);
  if (seconds) return Math.round(parseFloat(seconds[1]));

  return null;
}

/** "M:SS", clamped to zero — for a countdown display. */
export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}
