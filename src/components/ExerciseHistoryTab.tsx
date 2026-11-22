import { useEffect, useMemo, useState } from "react";
import { getExerciseHistoryIndex, type ExerciseHistory, type ExerciseSession } from "../lib/db/exerciseHistoryIndex";
import { getLatestTrainingMax } from "../lib/db/trainingMaxes";
import { detectCanonicalLift, LIFT_LABELS } from "../lib/lifts";
import { LineChart, type ChartPoint, type ChartSeries } from "./LineChart";
import { Sheet } from "./Sheet";

function formatDate(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatShortDate(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}

function formatSet(s: ExerciseSession["sets"][number], timed: boolean, repsOnly = false): string {
  const w = s.weight !== null ? `${s.weight}` : "—";
  const r = s.reps !== null ? `${s.reps}` : "—";
  if (timed) return s.weight ? `${r}s (+${w})` : `${r}s`;
  if (repsOnly) return `${r} reps`;
  return `${w} × ${r}`;
}

function bestSetLabel(session: ExerciseSession, timed: boolean, repsOnly = false): string {
  const working = session.sets.filter((s) => s.role !== "warmup");
  const pool = working.length > 0 ? working : session.sets;
  let best = pool[0];
  for (const s of pool) {
    const score = repsOnly ? (s.reps ?? 0) : (s.weight ?? 0) * (s.reps ?? 0);
    const bestScore = repsOnly ? (best.reps ?? 0) : (best.weight ?? 0) * (best.reps ?? 0);
    if (score > bestScore) best = s;
  }
  return formatSet(best, timed, repsOnly);
}

function current1RM(h: ExerciseHistory): number | null {
  return h.sessions.find((s) => s.estimated1RM !== null)?.estimated1RM ?? null;
}

export function ExerciseHistoryTab() {
  const [exercises, setExercises] = useState<ExerciseHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getExerciseHistoryIndex().then((r) => {
      if (!cancelled) {
        setExercises(r);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? exercises.filter((e) => e.key.includes(q)) : exercises;
  }, [exercises, query]);

  const open = exercises.find((e) => e.key === openKey) ?? null;

  return (
    <div className="exercise-history">
      <input
        type="search"
        className="exercise-history__search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search exercises"
        aria-label="Search exercises"
      />

      {loading && <p className="muted">Loading…</p>}
      {!loading && exercises.length === 0 && <p className="muted">No logged exercises yet — sets you log show up here.</p>}
      {!loading && exercises.length > 0 && visible.length === 0 && <p className="muted">No exercises match “{query}”.</p>}

      <div className="history-view__list">
        {visible.map((e) => {
          const oneRM = current1RM(e);
          return (
            <button key={e.key} type="button" className="history-row" onClick={() => setOpenKey(e.key)}>
              <div className="history-row__top">
                <span className="history-row__title">{e.name}</span>
                <span className="muted">{formatShortDate(e.sessions[0].date)}</span>
              </div>
              <div className="history-row__stats">
                <span>{oneRM !== null ? `Est. 1RM ${oneRM} lbs` : "No 1RM estimate"}</span>
                <span>
                  {e.sessions.length} session{e.sessions.length === 1 ? "" : "s"}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {open && <ExerciseSheet history={open} onClose={() => setOpenKey(null)} />}
    </div>
  );
}

type ChartMode = "1rm" | "volume";

function ExerciseSheet({ history, onClose }: { history: ExerciseHistory; onClose: () => void }) {
  const [mode, setMode] = useState<ChartMode>("1rm");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [testedMax, setTestedMax] = useState<number | null>(null);
  const lift = detectCanonicalLift(history.name);
  const timed = history.setType === "timed";
  const repsOnly = history.setType === "repsOnly";
  const hasOneRM = history.setType === "weightReps";

  useEffect(() => {
    let cancelled = false;
    if (lift) void getLatestTrainingMax(lift).then((tm) => !cancelled && setTestedMax(tm?.value ?? null));
    return () => {
      cancelled = true;
    };
  }, [lift]);

  const chronological = [...history.sessions].reverse();
  const oneRMPoints: ChartPoint[] = chronological
    .filter((s) => s.estimated1RM !== null)
    .map((s) => ({ date: s.date, value: s.estimated1RM as number }));
  const volumePoints: ChartPoint[] = chronological.map((s) => ({ date: s.date, value: repsOnly ? (s.bestReps ?? 0) : s.volumeLoad }));
  const showOneRM = hasOneRM && mode === "1rm";
  const series: ChartSeries[] = showOneRM
    ? [{ key: "e1rm", label: "Est. 1RM", color: "var(--series-e1rm)", points: oneRMPoints }]
    : [{ key: "volume", label: "Volume load", color: "var(--series-volume)", points: volumePoints }];
  const chartPoints = series[0].points;

  const strengthIndex = history.sessions.find((s) => s.strengthIndex !== null)?.strengthIndex ?? null;

  function toggle(date: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(date)) next.delete(date);
      else next.add(date);
      return next;
    });
  }

  return (
    <Sheet onClose={onClose} className="exercise-detail-sheet">
      <div className="progressive-overload-sheet__header">
        <h2>{history.name}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>

      {hasOneRM ? (
        <div className="exercise-stats">
          <div className="exercise-stats__tile">
            <span className="muted">Est. 1RM</span>
            <strong>{current1RM(history) ?? "—"}{current1RM(history) !== null && <small> lbs</small>}</strong>
          </div>
          <div className="exercise-stats__tile">
            <span className="muted">Strength Index</span>
            <strong>{strengthIndex ?? "—"}{strengthIndex !== null && <small> lbs</small>}</strong>
          </div>
        </div>
      ) : (
        <p className="muted">{timed ? "Timed exercise — no 1RM estimate." : repsOnly ? "Reps-only exercise — progress is best reps in a set." : "Assisted exercise — no 1RM estimate."}</p>
      )}
      {lift && testedMax !== null && (
        <span className="badge progressive-overload-sheet__tested-badge">
          Tested 1RM: {testedMax} lbs ({LIFT_LABELS[lift]})
        </span>
      )}
      {hasOneRM && (
        <p className="muted">
          Est. 1RM is Epley on your best working set. Strength Index also accounts for RPE and needs it logged. Neither is your tested 1RM.
        </p>
      )}

      {hasOneRM && (
        <div className="sheet-tabs progressive-overload-sheet__tabs">
          <button type="button" className={mode === "1rm" ? "sheet-tab sheet-tab--active" : "sheet-tab"} onClick={() => setMode("1rm")}>
            Est. 1RM
          </button>
          <button
            type="button"
            className={mode === "volume" ? "sheet-tab sheet-tab--active" : "sheet-tab"}
            onClick={() => setMode("volume")}
          >
            Volume load
          </button>
        </div>
      )}
      {chartPoints.length >= 2 ? (
        <div className="progressive-overload-sheet__chart">
          <LineChart series={series} yAxisLabel={showOneRM ? "lbs" : repsOnly ? "best reps" : "lbs × reps"} />
        </div>
      ) : (
        <p className="muted">Log this exercise in at least two sessions to see a trend.</p>
      )}

      <h3>Sessions</h3>
      <ul className="exercise-sessions">
        {history.sessions.map((s) => {
          const isOpen = expanded.has(s.date);
          return (
            <li key={s.date} className="exercise-sessions__item">
              <button type="button" className="exercise-sessions__head" aria-expanded={isOpen} onClick={() => toggle(s.date)}>
                <span>{formatDate(s.date)}</span>
                <span className="muted">Best {bestSetLabel(s, timed, repsOnly)}</span>
              </button>
              {isOpen && (
                <ol className="exercise-sessions__sets">
                  {s.sets.map((set) => (
                    <li key={set.setNumber}>
                      {formatSet(set, timed, repsOnly)}
                      {set.rpe !== null && <span className="muted"> @ RPE {set.rpe}</span>}
                      {set.role !== "working" && <span className="muted"> · {set.role === "warmup" ? "warm-up" : "drop set"}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
