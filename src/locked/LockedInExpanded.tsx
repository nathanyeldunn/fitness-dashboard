import { ExpandedShell } from "../components/home/ExpandedShell";
import { todayISO } from "../lib/dateUtils";
import { getLockedInStreak } from "../lib/db/lockedInData";
import { PASS_SCORE, streakTier, WEIGHTS, type DayStatus } from "../lib/lockedInStreak";
import { useDbData } from "../timeline/useDbData";
import { Milestones } from "./Milestones";
import { StreakIcon } from "./StreakIcon";
import "./locked.css";

const LABEL: Record<DayStatus, string> = { locked: "Locked in", grace: "Grace day", broken: "Reset", today: "In progress" };
const fmt = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

/** The streak, its rules and which item broke each recent day. */
export function LockedInExpanded({ onBack }: { onBack: () => void }) {
  const today = todayISO();
  const streak = useDbData(`locked:${today}`, () => getLockedInStreak(today));
  return (
    <ExpandedShell title="Locked In" onBack={onBack}>
      {streak && (
        <div className="expanded__body">
          <section className="expanded__card">
            <div className={`wte__big lk-total lk-tier--${streakTier(streak.current)}`}>
              <StreakIcon days={streak.current} size={28} />
              {streak.current} {streak.current === 1 ? "day" : "days"}
            </div>
            <span className="muted">Best: {streak.best}</span>
            <Milestones current={streak.current} />
          </section>
          <section className="expanded__card">
            <span className="muted">Last 30 days</span>
            {streak.days.length === 0 && <p className="muted">Log a day to start your streak.</p>}
            {streak.days
              .slice(-30)
              .reverse()
              .map((d) => (
                <div key={d.date} className="expanded__row">
                  <span>
                    {fmt(d.date)}
                    {d.failed.length > 0 && <span className="muted lk-missed">{d.date === today ? "Still open: " : "Missed: "}{d.failed.join(", ")}</span>}
                  </span>
                  <span className={`lk-status lk-status--${d.status}`}>{LABEL[d.status]}</span>
                </div>
              ))}
          </section>
          <section className="expanded__card">
            <span className="muted">
              A day needs {PASS_SCORE} of 100 points: {Object.entries(WEIGHTS).map(([item, points]) => `${item.toLowerCase()} ${points}`).join(", ")}. A planned rest day earns the training points, any supplement counts, and calories count within 10% of target.
            </span>
            <span className="muted">Each week also needs your cardio days, sauna days and 3 weigh-ins. One failed day a week is forgiven; a second resets the streak.</span>
          </section>
        </div>
      )}
    </ExpandedShell>
  );
}
