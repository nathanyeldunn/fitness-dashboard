import { useEffect, useState } from "react";

interface Props {
  /** ISO timestamp the session started at, or null if nothing's been logged yet. */
  startedAt: string | null;
}

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${m}:${ss}`;
}

/** Ticking "time since session start" display — session-only, never persisted. */
export function ElapsedClock({ startedAt }: Props) {
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const id = setInterval(() => forceTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  if (!startedAt) return <span className="elapsed-clock elapsed-clock--unstarted">Not started</span>;

  return <span className="elapsed-clock">{formatElapsed(Date.now() - new Date(startedAt).getTime())}</span>;
}
