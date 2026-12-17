import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import { getCalendarSettings } from "../lib/db/calendar";
import { getCalendarCells } from "../lib/db/calendarCells";
import { getWeeklyVolume } from "../lib/db/weeklyVolume";
import { laggingGroup, trainedShare } from "../lib/insights";
import { MUSCLE_GROUPS } from "../lib/muscles";
import { useDbData } from "../timeline/useDbData";

/** This month's share of available days trained against the three months before, and the muscle group falling behind. */
async function load(today: string) {
  const starts = [0, 1, 2, 3].map((back) => new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1)).toISOString().slice(0, 10));
  const dates: string[] = [];
  for (let d = starts[3]; d <= today; d = addDaysISO(d, 1)) dates.push(d);
  const [cells, settings, weeks] = await Promise.all([getCalendarCells(dates), getCalendarSettings(), getWeeklyVolume(today)]);
  const off = settings.defaultRestWeekdays.length > 0 ? settings.defaultRestWeekdays : [0];
  const share = (month: string) => {
    const days = dates.filter((d) => d.startsWith(month));
    const trained = days.filter((d) => cells.get(d)!.completed).length;
    // Today only counts once trained, so the morning does not read as a miss.
    const available = days.filter((d) => !off.includes(weekdayOfISO(d)) && (d < today || cells.get(d)!.completed)).length;
    return { trained, value: trainedShare(trained, available) };
  };
  const earlier = starts.slice(1).map((s) => share(s.slice(0, 7))).filter((s) => s.trained > 0 && s.value !== null);
  const group = laggingGroup(weeks.map((w) => w.groups));
  return {
    now: share(today.slice(0, 7)).value,
    usual: earlier.length === 0 ? null : earlier.reduce((t, s) => t + s.value!, 0) / earlier.length,
    group: group === null ? null : MUSCLE_GROUPS[group].label.toLowerCase(),
  };
}

export function Insights({ onPlanWorkout }: { onPlanWorkout: () => void }) {
  const today = todayISO();
  const data = useDbData(`insights:${today}`, () => load(today));
  if (!data || data.now === null) return null;
  return (
    <section className="tr-card">
      <p className="tl-eyebrow">Insights</p>
      <div className="tr-insights">
        <div>
          <b>Training consistency</b>
          <span>You've trained {data.now}% of available days this month.</span>
          {data.usual !== null && <span className="muted">{data.now >= data.usual ? "At or above your average" : "Below your average"}</span>}
        </div>
        <div>
          <b>Weekly focus</b>
          <span>{data.group ? `Your ${data.group} volume is down this week.` : "Your volume is keeping up this week."}</span>
          <button type="button" className="link-button" onClick={onPlanWorkout}>
            Plan workout →
          </button>
        </div>
      </div>
    </section>
  );
}
