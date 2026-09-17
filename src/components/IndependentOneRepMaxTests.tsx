import { CANONICAL_LIFTS } from "../lib/lifts";
import { OneRepMaxTestRow } from "./OneRepMaxTestRow";

/** All 4 canonical lifts' test-a-new-max rows together — used for a standalone "1RM test day" (see CustomWorkoutView). */
export function IndependentOneRepMaxTests() {
  return (
    <section className="check-in-section independent-tests">
      <h3>1RM Test</h3>
      <div className="independent-tests__panel">
        {CANONICAL_LIFTS.map((lift) => (
          <OneRepMaxTestRow key={lift} lift={lift} />
        ))}
      </div>
    </section>
  );
}
