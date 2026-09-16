import { useEffect, useState } from "react";
import { getSessionRollupsForExercise, type SessionRollup } from "../lib/db/progressiveOverload";
import { getTrainingMaxHistory } from "../lib/db/trainingMaxes";
import type { CanonicalLift } from "../lib/lifts";
import { LineChart, type ChartPoint, type ChartSeries } from "./LineChart";

interface Props {
  exerciseName: string;
  canonicalLift: CanonicalLift | null;
  onClose: () => void;
}

type Tab = "history" | "charts" | "records";

function formatShortDate(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatBestSet(best: SessionRollup["bestSet"]): string {
  if (!best) return "—";
  return `${best.weight}×${best.reps} @ RPE ${best.rpe}`;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function bestBy(rollups: SessionRollup[], key: (r: SessionRollup) => number | null): SessionRollup | null {
  let best: SessionRollup | null = null;
  let bestValue = -Infinity;
  for (const r of rollups) {
    const v = key(r);
    if (v !== null && v > bestValue) {
      bestValue = v;
      best = r;
    }
  }
  return best;
}

/**
 * Consolidated per-exercise History / Charts / Records sheet
 * (ROLLOUT-PLAN.md Phase 8). New UI over existing data only — no new
 * pipeline. Reached via a link inside ProgressiveOverloadSheet (the quick
 * in-context "Strength Index" glance during live logging stays exactly as
 * it is, unchanged; this is a second, deeper entry point for the same data,
 * not a replacement for it).
 */
export function ExerciseDetailSheet({ exerciseName, canonicalLift, onClose }: Props) {
  const [tab, setTab] = useState<Tab>("charts");
  const [rollups, setRollups] = useState<SessionRollup[]>([]);
  const [testedHistory, setTestedHistory] = useState<ChartPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const [r, tmHistory] = await Promise.all([
        getSessionRollupsForExercise(exerciseName),
        canonicalLift ? getTrainingMaxHistory(canonicalLift) : Promise.resolve([]),
      ]);
      if (cancelled) return;
      setRollups(r);
      setTestedHistory(tmHistory.map((t) => ({ date: t.createdAt.slice(0, 10), value: t.value })));
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [exerciseName, canonicalLift]);

  const strengthIndexPoints: ChartPoint[] = rollups
    .filter((r) => r.sessionE1RM !== null)
    .map((r) => ({ date: r.date, value: round1(r.sessionE1RM as number) }));

  // Tested 1RM and Strength Index are genuinely separate pipelines (see
  // progressiveOverload.ts) — kept as two distinctly labeled series here,
  // never combined into one line.
  const series: ChartSeries[] = [
    ...(testedHistory.length > 0
      ? [{ key: "tested", label: "Tested 1RM", color: "var(--accent)", points: testedHistory }]
      : []),
    ...(strengthIndexPoints.length > 0
      ? [{ key: "strength-index", label: "Strength Index", color: "var(--chart-2)", points: strengthIndexPoints }]
      : []),
  ];

  const bestStrengthIndex = bestBy(rollups, (r) => r.sessionE1RM);
  const bestVolume = bestBy(rollups, (r) => r.sessionVolumeLoad);
  const mostHardSets = bestBy(rollups, (r) => r.sessionHardSets);

  return (
    <div className="day-sheet-backdrop" onClick={onClose}>
      <div className="day-sheet exercise-detail-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="progressive-overload-sheet__header">
          <h2>{exerciseName}</h2>
          <button type="button" className="link-button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="sheet-tabs">
          <button
            type="button"
            className={tab === "history" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
            onClick={() => setTab("history")}
          >
            History
          </button>
          <button
            type="button"
            className={tab === "charts" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
            onClick={() => setTab("charts")}
          >
            Charts
          </button>
          <button
            type="button"
            className={tab === "records" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
            onClick={() => setTab("records")}
          >
            Records
          </button>
        </div>

        {loading && <p className="muted">Loading…</p>}

        {!loading && tab === "charts" && (
          <>
            {series.length === 0 ? (
              <p className="muted">No tested 1RM or logged working sets yet.</p>
            ) : (
              <>
                <div className="exercise-detail-sheet__legend">
                  {series.map((s) => (
                    <span className="exercise-detail-sheet__legend-item" key={s.key}>
                      <span className="exercise-detail-sheet__legend-dot" style={{ background: s.color }} />
                      {s.label}
                    </span>
                  ))}
                </div>
                <LineChart series={series} yAxisLabel="lbs" />
                <p className="muted">
                  Tested 1RM is your official formal-test max (used for plan %1RM math). Strength Index is a
                  continuous estimate from every logged working/drop set. Tracked separately on purpose — never
                  combined into one number.
                </p>
              </>
            )}
          </>
        )}

        {!loading && tab === "history" && (
          <>
            {rollups.length === 0 ? (
              <p className="muted">No logged sets for this exercise yet.</p>
            ) : (
              <div className="line-chart__table-wrap">
                <table className="line-chart__table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Best set</th>
                      <th>Est. 1RM</th>
                      <th>Volume load</th>
                      <th>Hard sets</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...rollups].reverse().map((r) => (
                      <tr key={r.date}>
                        <td>{formatShortDate(r.date)}</td>
                        <td>{formatBestSet(r.bestSet)}</td>
                        <td>{r.sessionE1RM !== null ? `${round1(r.sessionE1RM)} lbs` : "—"}</td>
                        <td>{Math.round(r.sessionVolumeLoad)}</td>
                        <td>{r.sessionHardSets}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {!loading && tab === "records" && (
          <>
            {rollups.length === 0 ? (
              <p className="muted">No logged sets for this exercise yet.</p>
            ) : (
              <div className="exercise-detail-sheet__records">
                <div className="exercise-detail-sheet__record">
                  <span className="muted">Best Strength Index (e1RM)</span>
                  <strong>
                    {bestStrengthIndex?.sessionE1RM != null ? `${round1(bestStrengthIndex.sessionE1RM)} lbs` : "—"}
                  </strong>
                  {bestStrengthIndex && <span className="muted">{formatShortDate(bestStrengthIndex.date)}</span>}
                </div>
                <div className="exercise-detail-sheet__record">
                  <span className="muted">Best volume-load session</span>
                  <strong>{bestVolume ? `${Math.round(bestVolume.sessionVolumeLoad)}` : "—"}</strong>
                  {bestVolume && <span className="muted">{formatShortDate(bestVolume.date)}</span>}
                </div>
                <div className="exercise-detail-sheet__record">
                  <span className="muted">Most hard sets (RPE ≥7) in a session</span>
                  <strong>{mostHardSets ? mostHardSets.sessionHardSets : "—"}</strong>
                  {mostHardSets && <span className="muted">{formatShortDate(mostHardSets.date)}</span>}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
