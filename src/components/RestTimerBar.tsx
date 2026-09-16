import { useEffect, useState } from "react";
import { formatCountdown } from "../lib/restTimer";

interface Props {
  /** Absolute timestamp (Date.now()-based) the rest ends at — not a plain decrementing counter, so it survives the tab being backgrounded without drifting. */
  endsAt: number;
  totalSeconds: number;
  colSpan: number;
  onDone: () => void;
}

/** A countdown row dropped into a set-table's tbody, between the just-completed working set and the next row. Session-only — never persisted. */
export function RestTimerBar({ endsAt, totalSeconds, colSpan, onDone }: Props) {
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.round((endsAt - Date.now()) / 1000)));

  useEffect(() => {
    const tick = () => setRemaining(Math.max(0, Math.round((endsAt - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [endsAt]);

  useEffect(() => {
    if (remaining <= 0) onDone();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const pct = totalSeconds > 0 ? Math.min(100, Math.max(0, ((totalSeconds - remaining) / totalSeconds) * 100)) : 100;

  return (
    <tr className="rest-row">
      <td colSpan={colSpan}>
        <div className="rest-row__bar">
          <div className="rest-row__fill" style={{ width: `${pct}%` }} />
          <span className="rest-row__label">Rest {formatCountdown(remaining)}</span>
          <button type="button" className="rest-row__skip" onClick={onDone}>
            Skip
          </button>
        </div>
      </td>
    </tr>
  );
}
