import { useEffect, useMemo, useState } from "react";
import { addDaysISO, todayISO, weekdayOfISO } from "../../lib/dateUtils";
import { getCalendarCells, type CalendarCell } from "../../lib/db/calendarCells";
import { WEEKDAY_LABELS } from "../../lib/weekdays";
import { CalendarKey } from "../CalendarKey";
import { IconDumbbell, IconMoon, IconTrophy } from "../icons";
import { subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function datesFrom(start: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => addDaysISO(start, i));
}

/** Whole weeks (Sunday first) covering the month that contains `today`, like the Calendar page grid. */
function monthDates(today: string): string[] {
  const [y, m] = today.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  const start = addDaysISO(first, -weekdayOfISO(first));
  const end = addDaysISO(last, 6 - weekdayOfISO(last));
  return datesFrom(start, (new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()) / 86400000 + 1);
}

function Cell({ date, cell, today, inMonth }: { date: string; cell: CalendarCell | undefined; today: string; inMonth: boolean }) {
  const outcome = cell?.outcome;
  const cls = [
    "cal__cell",
    !inMonth && "cal__cell--outside",
    cell?.isRest && "cal__cell--rest",
    cell?.completed && "cal__cell--logged",
    outcome === "newMax" && "cal__cell--new",
    outcome === "noImprovement" && "cal__cell--failed",
    date === today && "cal__cell--today",
  ]
    .filter(Boolean)
    .join(" ");
  const icon = !inMonth ? null : outcome && outcome !== "untested" ? <IconTrophy /> : cell?.hasLogged ? <IconDumbbell /> : cell?.isRest ? <IconMoon /> : null;
  return (
    <span className={cls}>
      <span className="cal__num">{Number(date.slice(8))}</span>
      {icon && <span className="cal__badge">{icon}</span>}
    </span>
  );
}

function CalendarTile({ size }: WidgetRenderProps) {
  const today = todayISO();
  const dates = useMemo(() => (size === "large" ? monthDates(today) : datesFrom(addDaysISO(today, -weekdayOfISO(today)), 14)), [size, today]);
  const [cells, setCells] = useState<Map<string, CalendarCell> | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void getCalendarCells(dates).then((c) => !cancelled && setCells(c));
    load();
    const unsub = subscribeHomeData(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, [dates]);

  if (!cells) return null;
  const monthPrefix = today.slice(0, 7);
  const [y, m] = today.split("-").map(Number);
  const title = size === "large" ? `${MONTHS[m - 1]} ${y}` : "Next 2 weeks";

  return (
    <div className={size === "large" ? "cal cal--large" : "cal"}>
      <span className="cal__title">{title}</span>
      <div className="cal__grid" style={{ gridTemplateRows: `12px repeat(${dates.length / 7}, minmax(0, 1fr))` }}>
        {WEEKDAY_LABELS.map((label, i) => (
          <span className="cal__weekday" key={`${label}${i}`}>
            {label.slice(0, 1)}
          </span>
        ))}
        {dates.map((d) => (
          <Cell key={d} date={d} cell={cells.get(d)} today={today} inMonth={size !== "large" || d.startsWith(monthPrefix)} />
        ))}
      </div>
      <CalendarKey compact />
    </div>
  );
}

export const calendarWidget: WidgetDefinition = {
  id: "calendar",
  title: "Calendar",
  description: "Your training calendar: logged days, 1RM results and rest days. Opens the full Calendar.",
  sizes: ["medium", "large"],
  defaultSize: "large",
  category: "Training",
  route: "expand-calendar",
  render: (props) => <CalendarTile {...props} />,
};
