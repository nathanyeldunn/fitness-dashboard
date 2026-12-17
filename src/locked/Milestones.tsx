import { MILESTONES, streakTier } from "../lib/lockedInStreak";

export function Milestones({ current }: { current: number }) {
  return (
    <div className={`lk-miles lk-tier--${streakTier(current)}`} aria-label={`Milestones: ${MILESTONES.join(", ")} days`}>
      {MILESTONES.map((m) => (
        <span key={m} className={current >= m ? "lk-mile lk-mile--on" : "lk-mile"}>
          <b>{m}</b>
        </span>
      ))}
    </div>
  );
}
