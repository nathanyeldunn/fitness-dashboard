import { useEffect, useState, type ReactNode } from "react";
import { achievedMilestone } from "../lib/strength";
import { MilestoneCelebration } from "./MilestoneCelebration";

const STORAGE_KEY = "strength.celebratedMilestone";

function readCelebrated(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw === null ? null : Number(raw);
  } catch {
    return null;
  }
}

function writeCelebrated(value: number) {
  try {
    localStorage.setItem(STORAGE_KEY, String(value));
  } catch {
    /* storage unavailable: the celebration may repeat, which is harmless */
  }
}

/**
 * Shared milestone-celebration behavior for every place the 1000 lb club total
 * shows (Calendar strip, Home widget). Pass the current training-max total once
 * it has loaded (null until then); render the returned node anywhere. The first
 * run only records where you already are, so existing progress never triggers it.
 */
export function useClubCelebration(total: number | null, enabled = true): ReactNode {
  const [celebrate, setCelebrate] = useState<{ milestone: number; total: number } | null>(null);

  useEffect(() => {
    if (total === null || !enabled) return;
    const achieved = achievedMilestone(total);
    const stored = readCelebrated();
    if (stored === null) {
      writeCelebrated(achieved);
    } else if (achieved > stored) {
      writeCelebrated(achieved);
      setCelebrate({ milestone: achieved, total });
    }
  }, [total, enabled]);

  if (!celebrate) return null;
  return (
    // Stops the celebration's own taps from reaching a Home tile's tap/drag handlers.
    <div onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      <MilestoneCelebration milestone={celebrate.milestone} total={celebrate.total} onClose={() => setCelebrate(null)} />
    </div>
  );
}
