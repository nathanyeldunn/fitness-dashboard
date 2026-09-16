import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import type { PlanRecord } from "../lib/db/schema";
import { IndependentOneRepMaxTests } from "./IndependentOneRepMaxTests";
import { PlanStartingMaxes } from "./PlanStartingMaxes";

/**
 * Training maxes, reachable generally instead of only mid-schedule
 * (ROLLOUT-PLAN.md Phase 7). PlanStartingMaxes and IndependentOneRepMaxTests
 * are kept as two separate entries here on purpose — whether they should
 * consolidate into one flow is still pinned/undecided, so this just gives
 * both an always-reachable home rather than merging them.
 */
export function TrainingMaxesSettings() {
  const [plans, setPlans] = useState<PlanRecord[]>([]);

  useEffect(() => {
    void db.plans
      .orderBy("importedAt")
      .reverse()
      .toArray()
      .then(setPlans);
  }, []);

  return (
    <div className="training-maxes-settings">
      <IndependentOneRepMaxTests />

      <section className="check-in-section">
        <h3>Plan starting maxes</h3>
        {plans.length === 0 ? (
          <p className="muted">No plans imported yet.</p>
        ) : (
          <div className="training-maxes-settings__plans">
            {plans.map((p) => (
              <div key={p.id} className="training-maxes-settings__plan">
                <h4>{p.name}</h4>
                <PlanStartingMaxes planId={p.id} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
