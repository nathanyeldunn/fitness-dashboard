import { CANONICAL_LIFTS } from "../lib/lifts";
import { OneRepMaxTestRow } from "./OneRepMaxTestRow";
import { PlanStartingMaxForLift } from "./PlanStartingMaxForLift";

/**
 * Training maxes, unified per lift (Phase D2) — one section per canonical
 * lift: log a new value (test or manual, via OneRepMaxTestRow), then apply
 * it to whichever imported plan(s) it should become the starting max for
 * (PlanStartingMaxForLift). Replaces the old plan-major layout (one section
 * per plan listing all 4 lifts), which stays intact elsewhere
 * (PlanStartingMaxes.tsx) for contexts that are legitimately about one
 * specific plan — scheduling it, or its row in Manage Imported Plans.
 */
export function TrainingMaxesSettings() {
  return (
    <div className="training-maxes-settings">
      {CANONICAL_LIFTS.map((lift) => (
        <section className="check-in-section" key={lift}>
          <div className="independent-tests__panel">
            <OneRepMaxTestRow lift={lift} />
          </div>
          <PlanStartingMaxForLift lift={lift} />
        </section>
      ))}
    </div>
  );
}
