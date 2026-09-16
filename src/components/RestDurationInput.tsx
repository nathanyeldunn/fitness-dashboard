import { useState } from "react";
import { formatCountdown, parseRestSeconds } from "../lib/restTimer";

interface Props {
  seconds: number;
  onChange: (seconds: number) => void;
}

/**
 * Editable "how long should the rest timer run" control. Auto-populated once
 * from the exercise's prescribed rest (or a default, if there isn't one —
 * e.g. a from-scratch exercise), then freely overridable — every timer this
 * exercise starts for the rest of the session uses whatever's set here.
 * Accepts the same free-text formats as a prescribed rest cell ("1:30",
 * "90s", "2min"), since it reuses that same parser.
 */
export function RestDurationInput({ seconds, onChange }: Props) {
  const [text, setText] = useState(() => formatCountdown(seconds));

  function commit(value: string) {
    const parsed = parseRestSeconds(value);
    const next = parsed ?? seconds;
    setText(formatCountdown(next));
    if (parsed !== null) onChange(next);
  }

  function step(delta: number) {
    const next = Math.max(0, seconds + delta);
    setText(formatCountdown(next));
    onChange(next);
  }

  return (
    <div className="rest-timer-config">
      <span className="rest-timer-config__label">Rest timer</span>
      <button type="button" className="rest-timer-config__step" onClick={() => step(-15)}>
        −15s
      </button>
      <input
        className="rest-timer-config__input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
      />
      <button type="button" className="rest-timer-config__step" onClick={() => step(15)}>
        +15s
      </button>
    </div>
  );
}
