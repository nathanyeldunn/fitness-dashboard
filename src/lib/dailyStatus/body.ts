import type { BodyInput, BodyResult } from "./types";

type Anchors = [number, number][];

/** Linear interpolation across (x, score) anchor points, clamped at both ends. */
export function interpolate(anchors: Anchors, x: number): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x1, y1] = anchors[i];
    if (x <= x1) {
      const [x0, y0] = anchors[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return anchors[anchors.length - 1][1];
}

const BULK: Anchors = [[-0.5, 0], [0, 40], [0.25, 100], [0.5, 100], [0.75, 60], [1.25, 0]];
// x is loss rate (%/week, positive = losing).
const CUT: Anchors = [[-0.5, 0], [0, 30], [0.25, 70], [0.5, 100], [1.0, 100], [1.5, 50], [2.0, 0]];
// x is total % change over the window.
const RECOMP: Anchors = [[-4, 0], [-2, 100], [1, 100], [3, 0]];

/** No goal mode (or too little data for it): 100 at a 1.5 lb swing in the weekly average or less, falling to 0 at 5 lb. */
export function stabilityScore(avgNow: number, avgWeekAgo: number): number {
  return interpolate([[1.5, 100], [5, 0]], Math.abs(avgNow - avgWeekAgo));
}

/**
 * Body progress. With a goal mode and enough weigh-ins, the weight trend sets a base score and outcome gates
 * (strength, protein, training, deficit) cap it and add flags. Calories carry no points: a slight deficit with
 * protein met and strength holding scores fully. Otherwise falls back to stability, then to missing.
 */
export function bodyProgress(b: BodyInput): BodyResult {
  if (b.mode && b.avgNow !== null && b.avgWindowAgo !== null && b.avgWindowAgo > 0 && b.windowDays > 0) {
    const pct = ((b.avgNow - b.avgWindowAgo) / b.avgWindowAgo) * 100;
    const rate = pct / (b.windowDays / 7);
    let score: number;
    let cap = 100;
    const flags: string[] = [];
    const limit = (value: number, flag: string) => {
      cap = Math.min(cap, value);
      flags.push(flag);
    };
    const s = b.strengthPct;
    const proteinLow = (min: number) => b.proteinAdherence !== null && b.proteinAdherence < min;
    const sessionsLow = b.sessionsPerWeek !== null && b.sessionsPerWeek < 4;
    if (b.mode === "bulk") {
      score = interpolate(BULK, rate);
      if (s !== null && s < 0) limit(50, "Gain may be mostly fat");
      else if (s !== null && s < 0.5) limit(70, "Strength flat");
      if (proteinLow(0.85)) limit(70, "Surplus not productive");
    } else if (b.mode === "cut") {
      score = interpolate(CUT, -rate);
      if (s !== null && s < -3) limit(50, "Possible lean-mass loss");
      if (sessionsLow) limit(70, "Training too low");
      if (proteinLow(0.85)) limit(70, "Protein low");
      if (b.deficitPct !== null && b.deficitPct > 15) limit(70, "Deficit aggressive");
    } else {
      score = interpolate(RECOMP, pct);
      if (s !== null && s < -1) limit(50, "Strength dropping");
      if (proteinLow(0.9)) limit(60, "Stalled, not recomp: protein");
      if (sessionsLow) limit(60, "Stalled, not recomp: training");
      if (b.deficitPct !== null && b.deficitPct >= 20 && s !== null && s < -1) flags.push("Deficit may be costing muscle");
    }
    return { score: Math.min(score, cap), source: "mode", flags };
  }
  if (b.avgNow !== null && b.avgWeekAgo !== null) return { score: stabilityScore(b.avgNow, b.avgWeekAgo), source: "stability", flags: [] };
  return { score: null, source: null, flags: [] };
}
