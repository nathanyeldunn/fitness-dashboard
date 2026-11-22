import { useState } from "react";
import type { ExerciseProgression } from "../lib/db/progressionLookup";
import type { ProgressionMethod } from "../lib/progression";

interface Props {
  progression: ExerciseProgression;
  onMethodChange: (method: ProgressionMethod | null) => void;
  onIncrementChange: (increment: number) => void;
}

const METHOD_LABELS: Record<ProgressionMethod, string> = { rpe: "RPE-based", double: "Double progression" };

function num(n: number): string {
  return String(Math.round(n * 10) / 10);
}

/** "Suggested 102.5 lb x 8 @ RPE 9" with the method toggle and a "why" breakdown. Display only — the card pre-fills the set rows. */
export function ProgressionSuggestion({ progression }: Pick<Props, "progression">) {
  const { suggestion } = progression;
  const [showWhy, setShowWhy] = useState(false);

  return (
    <div className="progression-suggestion">
      <div className="progression-suggestion__main">
        <span className="progression-suggestion__label">Suggested</span>
        {suggestion.weight !== null ? (
          <strong>
            {num(suggestion.weight)} lb{suggestion.reps !== null && ` × ${suggestion.reps}`}
            {suggestion.rpe !== null && ` @ RPE ${num(suggestion.rpe)}`}
          </strong>
        ) : (
          <span className="muted">No history yet and the plan has no fixed load.</span>
        )}
        {suggestion.source === "plan" && suggestion.weight !== null && <span className="muted"> (from the plan)</span>}
        {suggestion.flags.length > 0 && (
          <span className="progression-suggestion__flag" title={suggestion.flags.join("\n")}>
            ⚑
          </span>
        )}
        <button type="button" className="link-button" onClick={() => setShowWhy((v) => !v)}>
          {showWhy ? "Hide why" : "Why?"}
        </button>
      </div>
      {showWhy && (
        <div className="progression-suggestion__why">
          <ul>
            {suggestion.derivation.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
          {suggestion.flags.length > 0 && (
            <ul className="progression-suggestion__flags">
              {suggestion.flags.map((line, i) => (
                <li key={i}>⚑ {line}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** Method + rounding controls for the load suggestion; lives in the exercise options menu. */
export function ProgressionControls({
  control,
  onMethodChange,
  onIncrementChange,
}: {
  control: { override: ProgressionMethod | null; defaultMethod: ProgressionMethod; increment: number };
  onMethodChange: (method: ProgressionMethod | null) => void;
  onIncrementChange: (increment: number) => void;
}) {
  const { override, defaultMethod, increment } = control;
  const method = override ?? defaultMethod;
  const [incrementText, setIncrementText] = useState(String(increment));

  return (
    <div className="progression-suggestion__controls">
        <label>
          Method
          <select
            value={override ?? "auto"}
            onChange={(e) => onMethodChange(e.target.value === "auto" ? null : (e.target.value as ProgressionMethod))}
          >
            <option value="auto">Auto ({METHOD_LABELS[defaultMethod]})</option>
            <option value="rpe">{METHOD_LABELS.rpe}</option>
            <option value="double">{METHOD_LABELS.double}</option>
          </select>
        </label>
        <label>
          Round to
          <input
            className="field"
            inputMode="decimal"
            value={incrementText}
            onChange={(e) => setIncrementText(e.target.value)}
            onBlur={() => {
              const n = parseFloat(incrementText);
              if (n > 0) onIncrementChange(n);
              else setIncrementText(String(increment));
            }}
          />
          lb
        </label>
        <span className="muted">Using {METHOD_LABELS[method]}</span>
      </div>
  );
}
