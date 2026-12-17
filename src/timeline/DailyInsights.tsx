import { todayISO } from "../lib/dateUtils";
import { getDailyInsights } from "../lib/db/dailyInsightData";
import type { LockedStreak } from "../lib/lockedInStreak";
import { useDbData } from "./useDbData";

/** Today's two most important observations. */
export function DailyInsights({ streak }: { streak: LockedStreak }) {
  const today = todayISO();
  const insights = useDbData(`daily-insights:${today}`, () => getDailyInsights(today, streak));
  if (!insights || insights.length === 0) return null;
  return (
    <div className="tl-insights" aria-label="Today's insights">
      {insights.map((i) => (
        <p key={i.id} className={`tl-insight tl-insight--${i.tone}`}>
          {i.text}
        </p>
      ))}
    </div>
  );
}
