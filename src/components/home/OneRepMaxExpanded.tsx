import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getOneRepMaxOverview, ONE_RM_SERIES_WEEKS, type OneRepMaxLift } from "../../lib/db/strengthData";
import { getTrainingMaxHistory } from "../../lib/db/trainingMaxes";
import type { TrainingMaxRecord } from "../../lib/db/schema";
import { LIFT_LABELS, type CanonicalLift } from "../../lib/lifts";
import { BIG_4, roundTo5 } from "../../lib/strength";
import { LineChart } from "../LineChart";
import { OneRepMaxTestRow } from "../OneRepMaxTestRow";
import { Sheet } from "../Sheet";
import { ExpandedShell } from "./ExpandedShell";
import { emitHomeDataChanged } from "./dataBus";

const LIFT_COLOR: Record<CanonicalLift, string> = { squat: "var(--accent)", bench: "var(--chart-2)", deadlift: "var(--chart-3)", ohp: "var(--chart-4)" };

function fmtDate(d: string): string {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Expanded view of the 1RMs widget: one lift at a time, its estimated 1RM, 12-week trend, test history and a way to log a test. */
export function OneRepMaxExpanded({ onBack }: { onBack: () => void }) {
  const [lift, setLift] = useState<CanonicalLift>("squat");
  const [overview, setOverview] = useState<Record<CanonicalLift, OneRepMaxLift> | null>(null);
  const [history, setHistory] = useState<TrainingMaxRecord[]>([]);
  const [version, setVersion] = useState(0);
  const [logOpen, setLogOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getOneRepMaxOverview(), getTrainingMaxHistory(lift)]).then(([o, h]) => {
      if (cancelled) return;
      setOverview(o);
      setHistory([...h].reverse());
    });
    return () => {
      cancelled = true;
    };
  }, [lift, version]);

  if (!overview) return <ExpandedShell title="Estimated 1RMs" onBack={onBack}>{null}</ExpandedShell>;

  const empty = BIG_4.every((l) => overview[l].current === null);
  const d = overview[lift];
  const today = todayISO();
  const points = d.series
    .map((v, i) => ({ v, date: addDaysISO(today, -7 * (ONE_RM_SERIES_WEEKS - 1 - i)) }))
    .filter((p): p is { v: number; date: string } => p.v !== null)
    .map((p) => ({ date: p.date, value: p.v }));
  const latestMax = history[0];
  const closeLog = () => {
    setLogOpen(false);
    setVersion((v) => v + 1);
    emitHomeDataChanged();
  };

  return (
    <ExpandedShell title="Estimated 1RMs" onBack={onBack}>
      <div className="expanded__body">
        <div className="bwe__chips">
          {BIG_4.map((l) => (
            <button key={l} type="button" className={lift === l ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setLift(l)}>
              {LIFT_LABELS[l]}
            </button>
          ))}
        </div>

        {empty && (
          <section className="expanded__card">
            <span className="muted">No lift data yet. Log or test your squat, bench, deadlift or OHP.</span>
          </section>
        )}

        <section className="expanded__card">
          <span className="muted" style={{ color: LIFT_COLOR[lift] }}>
            {LIFT_LABELS[lift]} estimated 1RM
          </span>
          <div className="wte__big">
            {d.current ?? "—"} <span className="muted" style={{ fontSize: 14, fontWeight: 400 }}>lb</span>
          </div>
          <span className="muted">
            {d.delta === null ? "No change data yet" : d.delta === 0 ? "Same" : (
              <span style={{ color: d.delta > 0 ? "var(--success)" : "var(--danger)" }}>
                {d.delta > 0 ? "+" : "−"}
                {Math.abs(d.delta)}
              </span>
            )}
            {d.delta !== null && d.delta !== 0 && (d.deltaBasis === "test" ? " since last test" : " in 4 weeks")} · Epley
          </span>
          {points.length >= 2 ? (
            <LineChart series={[{ key: lift, label: LIFT_LABELS[lift], color: LIFT_COLOR[lift], points }]} yAxisLabel="lb" formatValue={(v) => String(Math.round(v))} />
          ) : (
            <span className="muted">Not enough data for a trend yet.</span>
          )}
        </section>

        <div className="wte__stats">
          <section className="expanded__card">
            <span className="muted">Last test</span>
            <div className="wte__stat">{d.lastTest ? `${d.lastTest.value} lb` : "—"}</div>
            <span className="muted">{d.lastTest ? fmtDate(d.lastTest.date) : "Never tested"}</span>
          </section>
          <section className="expanded__card">
            <span className="muted">Training max</span>
            <div className="wte__stat">{latestMax ? `${roundTo5(latestMax.value)} lb` : "—"}</div>
            <span className="muted">Used by plans</span>
          </section>
        </div>

        <section className="expanded__card">
          <span className="muted">{LIFT_LABELS[lift]} history</span>
          {history.length === 0 && <p className="muted">Nothing logged yet.</p>}
          {history.slice(0, 20).map((h) => (
            <div key={h.id} className="expanded__row">
              <span>
                {fmtDate(h.createdAt.slice(0, 10))} · {h.sourceExerciseId ? "Test" : h.source === "manual" ? "Manual" : "Estimated"}
              </span>
              <span className="muted">{roundTo5(h.value)} lb</span>
            </div>
          ))}
        </section>

        <section className="expanded__card">
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => setLogOpen(true)}>
            <span>Log a 1RM test</span>
            <span className="muted">{LIFT_LABELS[lift]} ›</span>
          </button>
        </section>
      </div>

      {logOpen && (
        <Sheet onClose={closeLog}>
          <div className="progressive-overload-sheet__header">
            <h2>Log {LIFT_LABELS[lift]} 1RM</h2>
            <button type="button" className="link-button" onClick={closeLog}>
              Done
            </button>
          </div>
          <OneRepMaxTestRow lift={lift} />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
