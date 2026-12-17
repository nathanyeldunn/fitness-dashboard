import { useMemo, useState } from "react";
import { CalendarKey } from "../components/CalendarKey";
import { DayHistory } from "../components/home/DayHistory";
import { IconChevronLeft } from "../components/icons";
import { ManageRestDays } from "../components/ManageRestDays";
import { buildMonthGrid, MONTH_LABELS, MonthGrid } from "../components/MonthGrid";
import { PlanSequenceSettings } from "../components/PlanSequenceSettings";
import { Sheet } from "../components/Sheet";
import type { WorkoutsTab } from "../components/WorkoutsView";
import { loadHiddenMarkers, MARKERS, saveHiddenMarkers, type MarkerId } from "../lib/calendarFilters";
import { todayISO } from "../lib/dateUtils";
import { getCalendarWeeks } from "../lib/db/calendarCells";
import { LockedCard } from "../locked/LockedCard";
import { useDbData } from "../timeline/useDbData";
import { Insights } from "./Insights";
import { loadTrainingSummary } from "./trainingData";
import "./training.css";

interface Props {
  onOpenScreen: (id: "weekly-volume" | "weekly-training" | "streak" | "locked-in" | "today-workout") => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  onOpenLibrary: (tab: WorkoutsTab) => void;
}

/** Month and day on screen, kept while a detail view is open. */
const view = { month: todayISO().slice(0, 7), selected: todayISO(), dayOpen: false };

const LIBRARY: { tab: WorkoutsTab; label: string; detail: string }[] = [
  { tab: "workouts", label: "History", detail: "Every finished workout" },
  { tab: "exercises", label: "Exercises", detail: "Records and progress by lift" },
  { tab: "templates", label: "Templates", detail: "Saved workouts to reuse" },
  { tab: "plans", label: "Plans", detail: "Import, build and schedule" },
];

type SheetId = "filters" | "more" | "restDays" | "order";

const fmt = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

function duration(ms: number | null): string {
  if (ms === null) return "—";
  const mins = Math.round(ms / 60000);
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

export function TrainingScreen({ onOpenScreen, onOpenWorkout, onOpenLibrary }: Props) {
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
  const summary = useDbData(`summary:${today}:${version}`, () => loadTrainingSummary(today));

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

  const maxTonnage = summary ? Math.max(1, ...summary.tonnageByWeek) : 1;
  const points = summary?.tonnageByWeek.map((t, i, all) => `${(i / (all.length - 1)) * 100},${28 - (t / maxTonnage) * 26}`).join(" ");

  return (
    <div className="training">
      <div className="tr-title">
        <div>
          <p className="tl-eyebrow tr-eyebrow">Training</p>
          <h1>Calendar</h1>
        </div>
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

      {summary && (
        <section className="tr-card">
          <p className="tr-card__head">
            <span className="tl-eyebrow">This week</span>
            <span className="muted">
              {fmt(summary.start)} – {fmt(summary.end)}
            </span>
          </p>
          <button type="button" className="tr-row" onClick={() => onOpenScreen("weekly-training")}>
            <span>
              <b className="tr-big">
                {summary.week.done} of {summary.week.target} sessions
              </b>
            </span>
            <span className="muted">›</span>
          </button>
          <button type="button" className="tr-row" onClick={() => onOpenScreen("weekly-volume")}>
            <span>
              <span>
                <b className="tr-big tr-big--accent">{Math.round(summary.tonnage).toLocaleString()}</b> <span className="muted">lb volume</span>
              </span>
              <span className="muted">Last week: {Math.round(summary.lastTonnage).toLocaleString()} lb</span>
            </span>
            <svg className="tr-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="Volume trend, last 4 weeks">
              <polyline points={points} />
            </svg>
          </button>
          <div className="tr-stats">
            <span>
              <b>{summary.rest}</b>Rest
            </span>
            <span>
              <b>{duration(summary.avgDurationMs)}</b>Avg duration
            </span>
            <button type="button" onClick={() => onOpenScreen("streak")}>
              <b>{summary.streak.current} wk</b>Streak ›
            </button>
          </div>
        </section>
      )}

      <LockedCard onOpen={() => onOpenScreen("locked-in")} onAllStreaks={() => onOpenScreen("streak")} />

      <Insights onPlanWorkout={() => onOpenScreen("today-workout")} />

      <section className="tr-card">
        <p className="tl-eyebrow">Library</p>
        {LIBRARY.map((l) => (
          <button key={l.tab} type="button" className="tr-row" onClick={() => onOpenLibrary(l.tab)}>
            <span>
              <b>{l.label}</b>
              <span className="muted">{l.detail}</span>
            </span>
            <span className="muted">›</span>
          </button>
        ))}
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
  );
}
