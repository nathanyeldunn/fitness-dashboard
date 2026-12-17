import { streakTier, type LockedStreak } from "../lib/lockedInStreak";
import { Milestones } from "./Milestones";
import { StreakIcon } from "./StreakIcon";
import "./locked.css";

/** The Locked In streak with its milestones, compact, at the top of Today. */
export function LockedCard({ streak, onOpen }: { streak: LockedStreak; onOpen: () => void }) {
  return (
    <button type="button" className={`lk-card lk-tier--${streakTier(streak.current)}`} onClick={onOpen}>
      <span className="lk-head">
        <StreakIcon days={streak.current} size={22} />
        <b>
          {streak.current} {streak.current === 1 ? "day" : "days"} locked in
        </b>
        <span className="muted">Best: {streak.best} ›</span>
      </span>
      <Milestones current={streak.current} />
    </button>
  );
}
