import { useMemo, useState } from "react";
import { CalendarKey } from "../components/CalendarKey";
import { DayHistory } from "../components/home/DayHistory";
import { ExpandedShell } from "../components/home/ExpandedShell";
import { IconChevronLeft } from "../components/icons";
import { ManageRestDays } from "../components/ManageRestDays";
import { buildMonthGrid, MONTH_LABELS, MonthGrid } from "../components/MonthGrid";
import { PlanSequenceSettings } from "../components/PlanSequenceSettings";
import { Sheet } from "../components/Sheet";
import type { WorkoutsTab } from "../components/WorkoutsView";
import { loadHiddenMarkers, MARKERS, saveHiddenMarkers, type MarkerId } from "../lib/calendarFilters";
import { todayISO } from "../lib/dateUtils";
import { getCalendarWeeks } from "../lib/db/calendarCells";
import { useDbData } from "../timeline/useDbData";
import "./training.css";

interface Props {
  onBack: () => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  onOpenLibrary: (tab: WorkoutsTab) => void;
}

/** Month and day on screen, kept while a workout opened from it is showing. */
const view = { month: todayISO().slice(0, 7), selected: todayISO(), dayOpen: false };

type SheetId = "filters" | "more" | "restDays" | "order";

/** The month-by-month calendar, opened from the button at the top of the app. */
export function CalendarScreen({ onBack, onOpenWorkout, onOpenLibrary }: Props) {
  const today = todayISO();
  const [month, setMonth] = useState(view.month);
  const [selected, setSelected] = useState(view.selected);
  const [hidden, setHidden] = useState(loadHiddenMarkers);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  /** The tapped day's history; stays open after visiting a workout from it. */
  const [dayOpen, setDayOpen] = useState(view.dayOpen);
  /** Bumped when rest days or plan order change, so the calendar and day reload. */
  const [version, setVersion] = useState(0);

  const year = Number(month.slice(0, 4));
  const monthIndex = Number(month.slice(5, 7)) - 1;
  const dates = useMemo(() => buildMonthGrid(year, monthIndex), [year, monthIndex]);
  const calendar = useDbData(`${month}:${version}`, () => getCalendarWeeks(dates));

  function pick(date: string) {
    view.selected = date;
    setSelected(date);
  }

  function showDay(open: boolean) {
    view.dayOpen = open;
    setDayOpen(open);
  }

  function showMonth(next: string) {
    view.month = next;
    setMonth(next);
  }

  const step = (delta: number) => showMonth(new Date(Date.UTC(year, monthIndex + delta, 1)).toISOString().slice(0, 7));

  function toggleMarker(id: MarkerId) {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    saveHiddenMarkers(next);
    setHidden(next);
  }

  function closeSheet() {
    setSheet(null);
    setVersion((v) => v + 1);
  }

  return (
    <ExpandedShell title="Calendar" onBack={onBack}>
      <div className="training">
        <div className="tr-tools">
          <button type="button" className="tr-btn" onClick={() => setSheet("filters")}>
            Filters{hidden.size > 0 ? ` (${hidden.size} off)` : ""}
          </button>
          <button type="button" className="tr-btn tr-btn--round" aria-label="Calendar options" onClick={() => setSheet("more")}>
            ⋯
          </button>
        </div>

      <section className="tr-card">
        <div className="tr-month">
          <button type="button" className="tr-month__arrow" aria-label="Previous month" onClick={() => step(-1)}>
            <IconChevronLeft width={20} height={20} />
          </button>
          <button type="button" className="tr-month__arrow tr-month__arrow--next" aria-label="Next month" onClick={() => step(1)}>
            <IconChevronLeft width={20} height={20} />
          </button>
          <h2>
            {MONTH_LABELS[monthIndex]} {year}
          </h2>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              showMonth(today.slice(0, 7));
              pick(today);
            }}
          >
            Today
          </button>
        </div>
        <MonthGrid
          dates={dates}
          prefix={month}
          cells={calendar?.cells ?? new Map()}
          weeks={calendar?.weeks ?? new Map()}
          selected={selected}
          onSelect={(d) => {
            pick(d);
            showDay(true);
          }}
          hidden={hidden}
        />
        <CalendarKey />
      </section>

      {dayOpen && (
        <Sheet onClose={() => showDay(false)}>
          <div className="progressive-overload-sheet__header">
            <h2>Day history</h2>
            <button type="button" className="link-button" onClick={() => showDay(false)}>
              Done
            </button>
          </div>
          <DayHistory
            date={selected}
            cell={calendar?.cells.get(selected)}
            version={version}
            onOpenWorkout={onOpenWorkout}
            trainingOnly
            onRestChanged={() => setVersion((v) => v + 1)}
          />
        </Sheet>
      )}

      {sheet && (
        <Sheet onClose={closeSheet}>
          <div className="progressive-overload-sheet__header">
            <h2>{sheet === "filters" ? "Show on calendar" : sheet === "restDays" ? "Default rest days" : sheet === "order" ? "Plan order" : "Calendar options"}</h2>
            <button type="button" className="link-button" onClick={closeSheet}>
              Done
            </button>
          </div>
          {sheet === "filters" &&
            MARKERS.map((m) => (
              <label key={m.id} className="tr-check">
                <span>{m.label}</span>
                <input type="checkbox" checked={!hidden.has(m.id)} onChange={() => toggleMarker(m.id)} />
              </label>
            ))}
          {sheet === "more" && (
            <>
              <button type="button" className="tr-row" onClick={() => setSheet("restDays")}>
                <b>Default rest days</b>
                <span className="muted">›</span>
              </button>
              <button type="button" className="tr-row" onClick={() => setSheet("order")}>
                <b>Plan order</b>
                <span className="muted">›</span>
              </button>
              <button type="button" className="tr-row" onClick={() => onOpenLibrary("plans")}>
                <b>Plans and start dates</b>
                <span className="muted">›</span>
              </button>
              <p className="muted">To mark a single day as rest, tap it on the calendar.</p>
            </>
          )}
          {sheet === "restDays" && <ManageRestDays />}
          {sheet === "order" && <PlanSequenceSettings />}
        </Sheet>
      )}
      </div>
    </ExpandedShell>
  );
}
