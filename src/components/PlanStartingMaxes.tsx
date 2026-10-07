import { useEffect, useState } from "react";
import { CANONICAL_LIFTS, LIFT_LABELS, type CanonicalLift } from "../lib/lifts";
import { getLatestTrainingMax, getPlanStartingMaxes, setPlanStartingMax } from "../lib/db/trainingMaxes";

interface Props {
  planId: string;
}

interface LiftRow {
  lift: CanonicalLift;
  savedValue: number | null;
  suggestedValue: number | null;
  inputValue: string;
}

export function PlanStartingMaxes({ planId }: Props) {
  const [rows, setRows] = useState<LiftRow[] | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [saved, ...suggested] = await Promise.all([
        getPlanStartingMaxes(planId),
        ...CANONICAL_LIFTS.map((lift) => getLatestTrainingMax(lift)),
      ]);
      const savedByLift = new Map(saved.map((r) => [r.lift, r.value]));
      const next: LiftRow[] = CANONICAL_LIFTS.map((lift, i) => {
        const savedValue = savedByLift.get(lift) ?? null;
        const suggestedValue = suggested[i]?.value ?? null;
        const initial = savedValue ?? suggestedValue;
        return { lift, savedValue, suggestedValue, inputValue: initial === null ? "" : String(initial) };
      });
      if (!cancelled) setRows(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [planId]);

  if (!rows) return null;

  const unsetCount = rows.filter((r) => r.savedValue === null).length;

  function updateInput(lift: CanonicalLift, value: string) {
    setRows((prev) => prev && prev.map((r) => (r.lift === lift ? { ...r, inputValue: value } : r)));
  }

  async function save(lift: CanonicalLift) {
    const row = rows?.find((r) => r.lift === lift);
    if (!row) return;
    const value = parseFloat(row.inputValue);
    if (!Number.isFinite(value) || value <= 0) return;
    await setPlanStartingMax(planId, lift, value);
    setRows((prev) => prev && prev.map((r) => (r.lift === lift ? { ...r, savedValue: value } : r)));
  }

  return (
    <div className="starting-maxes">
      <button
        type="button"
        className="btn-toggle"
        aria-pressed={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        Training maxes
        {unsetCount > 0 && <span className="badge badge--warn">{unsetCount} unset</span>}
      </button>

      {expanded && (
        <div className="starting-maxes__panel">
          <p className="muted">
            These stay fixed for this plan's entire duration — updating a lift here (or via a 1RM test later) never
            changes this plan's remaining %1RM math, only whatever plan you set up next.
          </p>
          {rows.map((row) => {
            const dirty = row.inputValue !== (row.savedValue === null ? "" : String(row.savedValue));
            return (
              <div className="starting-maxes__row" key={row.lift}>
                <span className="starting-maxes__label">{LIFT_LABELS[row.lift]}</span>
                <input
                  className="starting-maxes__input"
                  type="number"
                  inputMode="decimal"
                  step="2.5"
                  value={row.inputValue}
                  onChange={(e) => updateInput(row.lift, e.target.value)}
                  placeholder="not set"
                />
                <button type="button" disabled={!dirty} onClick={() => void save(row.lift)}>
                  Save
                </button>
                <span className="muted starting-maxes__status">
                  {row.savedValue !== null
                    ? dirty
                      ? "unsaved change"
                      : "confirmed for this plan"
                    : row.suggestedValue !== null
                      ? `suggested from last known ${LIFT_LABELS[row.lift]} max — not yet confirmed`
                      : "no prior value — enter a starting number"}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
