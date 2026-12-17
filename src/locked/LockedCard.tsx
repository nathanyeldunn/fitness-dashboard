import { todayISO } from "../lib/dateUtils";
import { streakTier } from "../lib/lockedInStreak";
import { getLockedInStreak } from "../lib/db/lockedInData";
import { useDbData } from "../timeline/useDbData";
import { Milestones } from "./Milestones";
import { StreakIcon } from "./StreakIcon";
import "./locked.css";

/** The Locked In streak with its milestones (mockup #1). */
export function LockedCard({ onOpen, onAllStreaks }: { onOpen: () => void; onAllStreaks: () => void }) {
  const today = todayISO();
  const streak = useDbData(`locked:${today}`, () => getLockedInStreak(today));
  if (!streak) return null;
  return (
    <section className="tr-card">
      <button type="button" className={`lk-head lk-tier--${streakTier(streak.current)}`} onClick={onOpen}>
        <StreakIcon days={streak.current} size={30} />
        <span className="lk-head__text">
          <span className="tl-eyebrow">Locked in streak</span>
          <b>
            {streak.current} {streak.current === 1 ? "day" : "days"}
          </b>
        </span>
        <span className="muted">Best: {streak.best} ›</span>
      </button>
      <Milestones current={streak.current} />
      <button type="button" className="link-button" onClick={onAllStreaks}>
        View all streaks
      </button>
    </section>
  );
}
