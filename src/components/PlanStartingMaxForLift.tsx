import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import type { PlanRecord } from "../lib/db/schema";
import type { CanonicalLift } from "../lib/lifts";
import { getLatestTrainingMax, getPlanStartingMax, setPlanStartingMax } from "../lib/db/trainingMaxes";

interface Props {
  lift: CanonicalLift;
}

interface PlanRow {
  plan: PlanRecord;
  savedValue: number | null;
  inputValue: string;
}

/**
 * Every imported plan's starting max for one lift — the transpose of
 * PlanStartingMaxes.tsx (which shows one plan's 4 lifts). Same underlying
 * getPlanStartingMax/setPlanStartingMax calls, just grouped the other way,
 * for the unified per-lift Settings section (Phase D2) and for applying a
 * freshly-tested max to a specific plan right from the workout it was
 * tested in.
 */
export function PlanStartingMaxForLift({ lift }: Props) {
  const [rows, setRows] = useState<PlanRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [plans, suggested] = await Promise.all([
        db.plans.orderBy("importedAt").reverse().toArray(),
        getLatestTrainingMax(lift),
      ]);
      const perPlan = await Promise.all(plans.map((p) => getPlanStartingMax(p.id, lift)));
      if (cancelled) return;
      const next: PlanRow[] = plans.map((plan, i) => {
        const savedValue = perPlan[i]?.value ?? null;
        const initial = savedValue ?? suggested?.value ?? null;
        return { plan, savedValue, inputValue: initial === null ? "" : String(initial) };
      });
      setRows(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [lift]);

  if (!rows || rows.length === 0) return null;

  function updateInput(planId: string, value: string) {
    setRows((prev) => prev && prev.map((r) => (r.plan.id === planId ? { ...r, inputValue: value } : r)));
  }

  async function save(planId: string) {
    const row = rows?.find((r) => r.plan.id === planId);
    if (!row) return;
    const value = parseFloat(row.inputValue);
    if (!Number.isFinite(value) || value <= 0) return;
    await setPlanStartingMax(planId, lift, value);
    setRows((prev) => prev && prev.map((r) => (r.plan.id === planId ? { ...r, savedValue: value } : r)));
  }

  return (
    <div className="starting-maxes__panel">
      {rows.map((row) => {
        const dirty = row.inputValue !== (row.savedValue === null ? "" : String(row.savedValue));
        return (
          <div className="starting-maxes__row" key={row.plan.id}>
            <span className="starting-maxes__label starting-maxes__label--wide">{row.plan.name}</span>
            <input
              className="starting-maxes__input"
              type="number"
              inputMode="decimal"
              step="2.5"
              value={row.inputValue}
              onChange={(e) => updateInput(row.plan.id, e.target.value)}
              placeholder="not set"
            />
            <button type="button" disabled={!dirty} onClick={() => void save(row.plan.id)}>
              Save
            </button>
            <span className="muted starting-maxes__status">
              {row.savedValue !== null ? (dirty ? "unsaved change" : "confirmed for this plan") : "not yet confirmed"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
