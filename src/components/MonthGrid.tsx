import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import type { CalendarCell } from "../lib/db/calendarCells";
import { shownCell, type MarkerId } from "../lib/calendarFilters";
import type { WeekSummary } from "../lib/weekAdherence";
import { WEEKDAY_LABELS } from "../lib/weekdays";
import { IconDumbbell, IconMoon, IconTrophy, IconTrophyDotted } from "./icons";

export const MONTH_LABELS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function ymd(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

/** Every date in the grid weeks spanning the month, padded so each row is a full week. */
export function buildMonthGrid(year: number, monthIndex: number): string[] {
  const first = ymd(year, monthIndex, 1);
  const last = ymd(year, monthIndex + 1, 0);
  const start = addDaysISO(first, -weekdayOfISO(first));
  const end = addDaysISO(last, 6 - weekdayOfISO(last));
  const out: string[] = [];
  for (let d = start; d <= end; d = addDaysISO(d, 1)) out.push(d);
  return out;
}

interface Props {
  dates: string[];
  /** "YYYY-MM" of the month shown; days outside it are dimmed. */
  prefix: string;
  cells: Map<string, CalendarCell>;
  weeks: Map<string, WeekSummary>;
  selected: string;
  onSelect: (date: string) => void;
  /** Marker types switched off by the calendar's filters. */
  hidden?: ReadonlySet<MarkerId>;
}

/** The month grid with each day's markers and every week's count against its target. */
export function MonthGrid({ dates, prefix, cells, weeks, selected, onSelect, hidden }: Props) {
  const today = todayISO();
  return (
          <div className="month-grid">
            {WEEKDAY_LABELS.map((label) => (
              <div className="month-grid__weekday" key={label}>
                {label}
              </div>
            ))}
            <div />
            {dates
              .filter((_, i) => i % 7 === 0)
              .map((start) => {
                const week = weeks.get(start);
                const level = week?.level && !hidden?.has(week.level) ? week.level : undefined;
                return (
                  <div className={level ? `month-grid__week month-grid__week--${level}` : "month-grid__week"} key={start}>
                    {Array.from({ length: 7 }, (_, i) => addDaysISO(start, i)).map((d) => {
                      const inMonth = d.startsWith(prefix);
                      const cell = shownCell(cells.get(d), hidden);
                      const outcome = inMonth ? cell?.outcome : undefined;
                      const isTest = Boolean(outcome);
                      const isTraining = inMonth && Boolean(cell?.hasLogged);
                      const isRest = inMonth && (Boolean(cell?.isRest) || cell?.mark === "flex");
                      const cls = [
                        "month-grid__cell",
                        !inMonth && "month-grid__cell--outside",
                        isRest && "month-grid__cell--rest",
                        inMonth && cell?.mark === "missed" && "month-grid__cell--missed",
                        cell?.completed && "month-grid__cell--logged",
                        outcome === "newMax" && "month-grid__cell--1rm-new",
                        outcome === "noImprovement" && "month-grid__cell--1rm-failed",
                        d === today && !hidden?.has("today") && "month-grid__cell--today",
                        d === selected && "month-grid__cell--selected",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      return (
                        <button type="button" key={d} className={cls} onClick={() => onSelect(d)}>
                          <span className="month-grid__daynum">{Number(d.slice(8))}</span>
                          {(isTraining || isRest) && (
                            <span
                              className={
                                isTest
                                  ? "month-grid__badge month-grid__badge--1rm"
                                  : isTraining
                                    ? "month-grid__badge month-grid__badge--training"
                                    : "month-grid__badge month-grid__badge--rest"
                              }
                            >
                              {outcome === "noImprovement" ? <IconTrophyDotted /> : isTest ? <IconTrophy /> : isTraining ? <IconDumbbell /> : <IconMoon />}
                            </span>
                          )}
                        </button>
                      );
                    })}
                    <span className="month-grid__count">{week ? `${week.done}/${week.target}` : ""}</span>
                  </div>
                );
              })}
          </div>
  );
}
