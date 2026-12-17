import { Fragment, useEffect, useState, type ReactNode } from "react";
import { loadPrefs, type TodaySectionId } from "./sectionPrefs";
import { IconCheck, IconChevronLeft, IconDumbbell, IconMoon, IconTrophy, IconTrophyDotted } from "../components/icons";
import { LockedCard } from "../locked/LockedCard";
import { DailyInsights } from "./DailyInsights";
import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import { getCalendarWeeks } from "../lib/db/calendarCells";
import { getLockedInStreak } from "../lib/db/lockedInData";
import { publishStreak } from "../lib/widgetSync";
import { BodySection, MealsSection, SleepSection, StatusSection, type OpenScreen } from "./sections";
import { MARK_LABEL, stripMark } from "./dayMark";
import { shownDate, todayState } from "./todayState";
import { useDbData } from "./useDbData";
import { WorkoutSection } from "./WorkoutSection";
import "./timeline.css";

interface Props {
  onOpenPlanDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onUseTemplate: () => void;
  onOpenScreen: OpenScreen;
  /** Opens the "log workout" menu (skip, jump a week, pick another day) on a date. */
  onPickWorkout: (date: string) => void;
}

const fmt = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });

/** The day as a timeline: Status, Sleep, Workout, Meals, Body, each collapsed to one line until opened. */
export function TodayScreen({ onOpenPlanDay, onBuildFromScratch, onUseTemplate, onOpenScreen, onPickWorkout }: Props) {
  const [date, setDate] = useState(shownDate);
  const today = todayISO();
  const streak = useDbData(`locked:${today}`, () => getLockedInStreak(today));

  const current = streak?.current;
  useEffect(() => {
    if (current !== undefined) void publishStreak(current, today);
  }, [current, today]);

  const [prefs] = useState(loadPrefs);
  const sections: Record<TodaySectionId, ReactNode> = {
    status: <StatusSection date={date} />,
    sleep: <SleepSection date={date} />,
    workout: (
          <WorkoutSection
            date={date}
            onOpenPlanDay={onOpenPlanDay}
            onBuildFromScratch={onBuildFromScratch}
            onUseTemplate={onUseTemplate}
            onPickWorkout={onPickWorkout}
            onOpenScreen={onOpenScreen}
          />
    ),
    meals: <MealsSection date={date} onOpenScreen={onOpenScreen} />,
    body: <BodySection date={date} onOpenScreen={onOpenScreen} />,
  };

  function pick(next: string) {
    if (!next || next > today) return;
    todayState.date = next === today ? null : next;
    setDate(next);
  }

  return (
    <div className="timeline">
      {streak && <LockedCard streak={streak} onOpen={() => onOpenScreen("locked-in")} />}

      <div className="tl-date">
        <button type="button" className="tl-date__arrow" aria-label="Previous day" onClick={() => pick(addDaysISO(date, -1))}>
          <IconChevronLeft width={20} height={20} />
        </button>
        <label className="tl-date__label">
          <span className="tl-eyebrow">{date === today ? "Today" : fmt(date, { weekday: "long" })}</span>
          <span className="tl-date__value">
            {fmt(date, { month: "short", day: "numeric", year: "numeric" })}
            <IconChevronLeft className="tl-date__caret" width={18} height={18} />
          </span>
          <input type="date" aria-label="Pick a date" value={date} max={today} onChange={(e) => pick(e.target.value)} />
        </label>
        <button type="button" className="tl-date__arrow tl-date__arrow--next" aria-label="Next day" disabled={date === today} onClick={() => pick(addDaysISO(date, 1))}>
          <IconChevronLeft width={20} height={20} />
        </button>
      </div>

      <WeekStrip date={date} onPick={pick} />

      {date === today && streak && <DailyInsights streak={streak} />}

      {/* Keyed by date so every section starts clean on another day. */}
      <div className="tl-sections" key={date}>
        {prefs.order
          .filter((id) => !prefs.hidden.includes(id))
          .map((id) => (
            <Fragment key={id}>{sections[id]}</Fragment>
          ))}
      </div>
    </div>
  );
}

/** The Sunday-first week around the shown date, with what happened each day. */
function WeekStrip({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const start = addDaysISO(date, -weekdayOfISO(date));
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
  const data = useDbData(start, () => getCalendarWeeks(days));
  const today = todayISO();
  const week = data?.weeks.get(start);
  return (
    <div className={week?.level ? `tl-weekbox tl-weekbox--${week.level}` : "tl-weekbox"}>
      <div className="tl-week">
        {days.map((d) => {
          const mark = stripMark(data?.cells.get(d));
          const cls = ["tl-day", d === date && "tl-day--on", d === today && "tl-day--today"].filter(Boolean).join(" ");
          return (
            <button
              key={d}
              type="button"
              className={cls}
              disabled={d > today}
              aria-label={[fmt(d, { weekday: "long", month: "long", day: "numeric" }), MARK_LABEL[mark]].filter(Boolean).join(", ")}
              aria-pressed={d === date}
              onClick={() => onPick(d)}
            >
              <span className="tl-day__name">{fmt(d, { weekday: "short" })}</span>
              <span className={`tl-day__tile tl-day__tile--${mark}`}>
                <span className="tl-day__num">{Number(d.slice(8))}</span>
                <span className="tl-day__mark">
                {mark === "done" && <IconCheck width={12} height={12} />}
                {(mark === "newMax" || mark === "test") && <IconTrophy width={12} height={12} />}
                {mark === "noGain" && <IconTrophyDotted width={14} height={14} />}
                {mark === "started" && <IconDumbbell width={12} height={12} />}
                {mark === "rest" && <IconMoon width={12} height={12} />}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {week?.level && (
        <p className="tl-weekbox__note">
          {week.level === "under" ? "Under 4" : "Short week"} · {week.done} of {week.target}
        </p>
      )}
    </div>
  );
}
