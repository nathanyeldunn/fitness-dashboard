import { useEffect, useState } from "react";
import { getSessionRollupsForExercise, type SessionRollup } from "../lib/db/progressiveOverload";
import { getLatestTrainingMax } from "../lib/db/trainingMaxes";
import { LIFT_LABELS, type CanonicalLift } from "../lib/lifts";
import { LineChart, type ChartPoint, type ChartSeries } from "./LineChart";

interface Props {
  exerciseName: string;
  /** For the optional read-only "Tested 1RM" badge only — never plotted alongside the e1RM series, never recalculated here. */
  canonicalLift: CanonicalLift | null;
  onClose: () => void;
  /** Opens the deeper History/Charts/Records sheet (ROLLOUT-PLAN.md Phase 8) — this quick glance stays exactly as it is otherwise. */
  onOpenDetail: () => void;
}

type ChartMode = "e1rm" | "volume";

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

function rollingAverage(points: ChartPoint[], window: number): ChartPoint[] {
  return points.map((p, i) => {
    const slice = points.slice(Math.max(0, i - window + 1), i + 1);
    const avg = slice.reduce((sum, x) => sum + x.value, 0) / slice.length;
    return { date: p.date, value: round1(avg) };
  });
}

function formatDelta(diff: number): string {
  const rounded = round1(diff);
  return `${rounded > 0 ? "+" : ""}${rounded} lbs`;
}

export function ProgressiveOverloadSheet({ exerciseName, canonicalLift, onClose, onOpenDetail }: Props) {
  const [rollups, setRollups] = useState<SessionRollup[]>([]);
  const [testedMax, setTestedMax] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [chartMode, setChartMode] = useState<ChartMode>("e1rm");
  const [showRollingAvg, setShowRollingAvg] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void (async () => {
      const [r, tm] = await Promise.all([
        getSessionRollupsForExercise(exerciseName),
        canonicalLift ? getLatestTrainingMax(canonicalLift) : Promise.resolve(undefined),
      ]);
      if (!cancelled) {
        setRollups(r);
        setTestedMax(tm?.value ?? null);
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [exerciseName, canonicalLift]);

  const e1rmPoints: ChartPoint[] = rollups
    .filter((r) => r.sessionE1RM !== null)
    .map((r) => ({ date: r.date, value: round1(r.sessionE1RM as number) }));
  const volumePoints: ChartPoint[] = rollups.map((r) => ({ date: r.date, value: Math.round(r.sessionVolumeLoad) }));
  const hasEnoughE1RM = e1rmPoints.length >= 2;

  const series: ChartSeries[] =
    chartMode === "e1rm"
      ? [
          { key: "e1rm", label: "Estimated 1RM", color: "var(--series-e1rm)", points: e1rmPoints },
          ...(showRollingAvg && e1rmPoints.length > 0
            ? [
                {
                  key: "e1rm-avg",
                  label: "3-session avg",
                  color: "var(--series-e1rm-avg)",
                  points: rollingAverage(e1rmPoints, 3),
                },
              ]
            : []),
        ]
      : [{ key: "volume", label: "Volume load", color: "var(--series-volume)", points: volumePoints }];

  const lastE1RM = e1rmPoints[e1rmPoints.length - 1];
  const prevE1RM = e1rmPoints[e1rmPoints.length - 2];
  const firstE1RM = e1rmPoints[0];

  return (
    <div className="day-sheet-backdrop" onClick={onClose}>
      <div className="day-sheet progressive-overload-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="progressive-overload-sheet__header">
          <h2>{exerciseName}</h2>
          <button type="button" className="link-button" onClick={onClose}>
            Close
          </button>
        </div>
        <p className="muted">
          This is estimated from logged sets and RPE. It is not your tested 1RM and is not used to set plan weights.
        </p>
        {testedMax !== null && canonicalLift && (
          <span className="badge progressive-overload-sheet__tested-badge">
            Tested 1RM: {testedMax} lbs ({LIFT_LABELS[canonicalLift]})
          </span>
        )}

        {loading && <p className="muted">Loading…</p>}

        {!loading && rollups.length === 0 && <p className="muted">No logged sets for this exercise yet.</p>}

        {!loading && rollups.length > 0 && (
          <>
            {!hasEnoughE1RM ? (
              <p className="muted">Log more working sets with RPE to see a trend.</p>
            ) : (
              <>
                <div className="progressive-overload-sheet__deltas">
                  {prevE1RM && (
                    <span>
                      vs previous session: <strong>{formatDelta(lastE1RM.value - prevE1RM.value)}</strong>
                    </span>
                  )}
                  {firstE1RM && firstE1RM !== lastE1RM && (
                    <span>
                      vs first session: <strong>{formatDelta(lastE1RM.value - firstE1RM.value)}</strong>
                    </span>
                  )}
                </div>
                {chartMode === "e1rm" && (
                  <label className="progressive-overload-sheet__avg-toggle">
                    <input
                      type="checkbox"
                      checked={showRollingAvg}
                      onChange={(e) => setShowRollingAvg(e.target.checked)}
                    />
                    3-session rolling average
                  </label>
                )}
              </>
            )}

            <div className="sheet-tabs progressive-overload-sheet__tabs">
              <button
                type="button"
                className={chartMode === "e1rm" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
                onClick={() => setChartMode("e1rm")}
              >
                Estimated 1RM (from working sets)
              </button>
              <button
                type="button"
                className={chartMode === "volume" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
                onClick={() => setChartMode("volume")}
              >
                Volume load
              </button>
            </div>

            <div className="progressive-overload-sheet__chart">
              <LineChart series={series} yAxisLabel={chartMode === "e1rm" ? "lbs" : "lbs × reps"} />
            </div>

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
          </>
        )}
        <button type="button" className="link-button progressive-overload-sheet__detail-link" onClick={onOpenDetail}>
          View full History, Charts & Records →
        </button>
      </div>
    </div>
  );
}
