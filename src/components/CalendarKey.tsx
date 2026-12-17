import { IconDumbbell, IconMoon, IconTrophy, IconTrophyDotted } from "./icons";

/** One key for the Calendar page and the Home calendar tile: sample cells showing icon + colour together. */
export function CalendarKey({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? "cal-key cal-key--compact" : "cal-key"} aria-label="Calendar key">
      <span>
        <i className="cal-key__cell cal-key__cell--logged"><IconDumbbell /></i>Trained
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--new"><IconTrophy /></i>New 1RM
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--failed"><IconTrophyDotted /></i>No gain
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--rest"><IconMoon /></i>Rest
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--today" />Today
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--missed" />Missed
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--short" />Short week
      </span>
      <span>
        <i className="cal-key__cell cal-key__cell--under" />Under 4
      </span>
    </div>
  );
}
