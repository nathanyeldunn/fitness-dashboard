import { CLUB_BASE } from "../strength";
import type { StrengthInput } from "./types";

/** Maps a 30-day change in percent to 0-100: +1% or better is 100, 0% is 75, -3% or worse is 0. */
export function progressScore(pct: number): number {
  return Math.min(100, Math.max(0, 75 + 25 * pct));
}

function pctChange(now: number | null, then: number | null): number | null {
  if (now === null || then === null || then <= 0) return null;
  return ((now - then) / then) * 100;
}

/** Percent change over 30 days: DOTS when available on both ends, otherwise the Big 3 total. */
export function strengthChangePct(s: StrengthInput): number | null {
  return pctChange(s.dotsNow, s.dots30dAgo) ?? pctChange(s.fullTotal, s.fullTotal30dAgo);
}

/** Distance to the 1000 lb club (total / 1000, 100 once in it). Deliberately not the app's per-100-lb milestone progress, which resets to 0 at 1000 and would make the score drop on joining the club; progress past 1000 is rewarded through the 30-day term instead. */
export function clubScore(total: number): number {
  return Math.min(100, (total / CLUB_BASE) * 100);
}

/** Half 30-day progress, half club distance; club alone when there is no 30-day baseline. Missing if any Big 3 lift has no data. */
export function strengthScore(s: StrengthInput): number | null {
  if (s.fullTotal === null) return null;
  const club = clubScore(s.fullTotal);
  const pct = strengthChangePct(s);
  if (pct === null) return club;
  return 0.5 * progressScore(pct) + 0.5 * club;
}
