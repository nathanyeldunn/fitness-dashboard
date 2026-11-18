import { useEffect, useMemo, useState } from "react";
import { db } from "../lib/db/database";
import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import type {
  CalendarDayRecord,
  CustomWorkoutRecord,
  DayRecord,
  PlanRecord,
  PlanScheduleRecord,
  WeekRecord,
} from "../lib/db/schema";
import {
  addManualRestDay,
  getCalendarDaysInRange,
  getCalendarSettings,
  getManualRestDays,
  getPlanSchedules,
  removeManualRestDay,
} from "../lib/db/calendar";
import { getCustomWorkoutsInRange } from "../lib/db/customWorkouts";
import { getOneRepMaxTestOutcomes, type OneRepMaxTestOutcome } from "../lib/db/trainingMaxes";
import { PlanStartingMaxes } from "./PlanStartingMaxes";
import { NutritionSummary } from "./NutritionSummary";
import { NutritionView } from "./NutritionView";
import { WEEKDAY_LABELS } from "../lib/weekdays";
import { IconDumbbell, IconMoon, IconTrophy, IconX } from "./icons";
import { PageHeader } from "./PageHeader";
import { LogWorkoutSheet } from "./LogWorkoutSheet";
import { Sheet } from "./Sheet";
import { StrengthStrip } from "./StrengthStrip";

interface Props {
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (date: string) => void;
  onNavigateToImport: () => void;
  onOpenSettings: () => void;
  /** Bump this (e.g. on returning from the full-screen WorkoutLogView) to force the grid's cached status badges to refetch. */
  refreshSignal?: number;
}

const MONTH_LABELS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function ymdISO(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

function dayOfMonthOf(dateISO: string): number {
  return new Date(`${dateISO}T00:00:00Z`).getUTCDate();
}

function formatDateLong(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Every date in the grid week(s) spanning this month — pads with adjacent-month days so every row is a full week. */
function buildMonthGrid(year: number, monthIndex: number): string[] {
  const firstOfMonth = ymdISO(year, monthIndex, 1);
  const lastDayNum = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const lastOfMonth = ymdISO(year, monthIndex, lastDayNum);

  const gridStart = addDaysISO(firstOfMonth, -weekdayOfISO(firstOfMonth));
  const gridEnd = addDaysISO(lastOfMonth, 6 - weekdayOfISO(lastOfMonth));

  const dates: string[] = [];
  let cursor = gridStart;
  while (cursor <= gridEnd) {
    dates.push(cursor);
    cursor = addDaysISO(cursor, 1);
  }
  return dates;
}

interface GridEntry {
  calendarDay: CalendarDayRecord;
  day: DayRecord;
  week: WeekRecord | undefined;
  schedule: PlanScheduleRecord | undefined;
  plan: PlanRecord | undefined;
}

/** "Squat, Deadlift & 4 accessories" — first two exercise names plus a count of the rest, matching the mockup's Today card footnote. */
function summarizeExercises(names: string[]): string {
  if (names.length === 0) return "";
  if (names.length <= 2) return names.join(" & ");
  return `${names.slice(0, 2).join(", ")} & ${names.length - 2} accessor${names.length - 2 === 1 ? "y" : "ies"}`;
}

export function CalendarView({ onSelectDay, onBuildFromScratch, onNavigateToImport, onOpenSettings, refreshSignal }: Props) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [todayExerciseSummary, setTodayExerciseSummary] = useState<string | null>(null);

  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [schedules, setSchedules] = useState<PlanScheduleRecord[]>([]);
  const [defaultRestWeekdays, setDefaultRestWeekdaysState] = useState<number[]>([]);
  const [entriesByDate, setEntriesByDate] = useState<Map<string, GridEntry>>(new Map());
  const [customWorkoutsByDate, setCustomWorkoutsByDate] = useState<Map<string, CustomWorkoutRecord>>(new Map());
  const [manualRestDates, setManualRestDates] = useState<Set<string>>(new Set());
  const [oneRepMaxOutcomeByDate, setOneRepMaxOutcomeByDate] = useState<Map<string, OneRepMaxTestOutcome>>(new Map());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showLogSheet, setShowLogSheet] = useState(false);

  const gridDates = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  async function loadStaticData() {
    const [p, s, settings] = await Promise.all([
      db.plans.orderBy("importedAt").reverse().toArray(),
      getPlanSchedules(),
      getCalendarSettings(),
    ]);
    setPlans(p);
    setSchedules(s);
    setDefaultRestWeekdaysState(settings.defaultRestWeekdays);
    return { plans: p, schedules: s };
  }

  async function loadGrid(planList: PlanRecord[], scheduleList: PlanScheduleRecord[]) {
    const rangeStart = gridDates[0];
    const rangeEnd = gridDates[gridDates.length - 1];
    const [calDays, manualRests, customWorkouts] = await Promise.all([
      getCalendarDaysInRange(rangeStart, rangeEnd).then((rows) => rows.filter((c) => c.status === "completed")),
      getManualRestDays(rangeStart, rangeEnd),
      getCustomWorkoutsInRange(rangeStart, rangeEnd),
    ]);
    const dayIds = calDays.map((c) => c.dayId);
    const days = dayIds.length > 0 ? await db.days.where("id").anyOf(dayIds).toArray() : [];
    const weekIds = [...new Set(days.map((d) => d.weekId))];
    const weeks = weekIds.length > 0 ? await db.weeks.where("id").anyOf(weekIds).toArray() : [];

    const { byDayId: oneRmOutcomeByDayId, byCustomWorkoutId: oneRmOutcomeByWorkoutId } = await getOneRepMaxTestOutcomes(
      dayIds,
      customWorkouts.map((w) => w.id),
    );
    const oneRmOutcomeByDate = new Map<string, OneRepMaxTestOutcome>();
    for (const cd of calDays) {
      const outcome = oneRmOutcomeByDayId.get(cd.dayId);
      if (outcome) oneRmOutcomeByDate.set(cd.scheduledDate, outcome);
    }
    for (const w of customWorkouts) {
      const outcome = oneRmOutcomeByWorkoutId.get(w.id);
      if (outcome) oneRmOutcomeByDate.set(w.date, outcome);
    }
    setOneRepMaxOutcomeByDate(oneRmOutcomeByDate);

    const dayById = new Map(days.map((d) => [d.id, d]));
    const weekById = new Map(weeks.map((w) => [w.id, w]));
    const scheduleById = new Map(scheduleList.map((s) => [s.id, s]));
    const planById = new Map(planList.map((p) => [p.id, p]));

    const next = new Map<string, GridEntry>();
    for (const cd of calDays) {
      const day = dayById.get(cd.dayId);
      if (!day) continue;
      const schedule = scheduleById.get(cd.planScheduleId);
      const candidate: GridEntry = {
        calendarDay: cd,
        day,
        week: weekById.get(day.weekId),
        schedule,
        plan: schedule ? planById.get(schedule.planId) : undefined,
      };
      next.set(cd.scheduledDate, candidate);
    }
    setEntriesByDate(next);
    setManualRestDates(new Set(manualRests.map((m) => m.date)));
    setCustomWorkoutsByDate(new Map(customWorkouts.map((w) => [w.date, w])));
  }

  useEffect(() => {
    void loadStaticData().then(({ plans: p, schedules: s }) => loadGrid(p, s));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadGrid(plans, schedules);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridDates]);

  async function refreshAll() {
    const { plans: p, schedules: s } = await loadStaticData();
    await loadGrid(p, s);
  }

  useEffect(() => {
    if (refreshSignal !== undefined) void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  const today = todayISO();
  const todayEntry = entriesByDate.get(today);
  const todayDayIdForSummary = todayEntry ? todayEntry.day.id : null;
  useEffect(() => {
    if (!todayDayIdForSummary) {
      setTodayExerciseSummary(null);
      return;
    }
    let cancelled = false;
    void db.exercises
      .where("dayId")
      .equals(todayDayIdForSummary)
      .sortBy("order")
      .then((exs) => {
        if (!cancelled) setTodayExerciseSummary(summarizeExercises(exs.map((e) => e.name)));
      });
    return () => {
      cancelled = true;
    };
  }, [todayDayIdForSummary]);

  function goToMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  }

  const selectedEntry = selectedDate ? entriesByDate.get(selectedDate) : undefined;
  const selectedCustomWorkout = selectedDate ? customWorkoutsByDate.get(selectedDate) : undefined;
  const selectedIsManualRest = selectedDate ? manualRestDates.has(selectedDate) : false;
  const currentMonthPrefix = `${viewYear}-${pad2(viewMonth + 1)}`;
  const headerSubtitle = todayEntry
    ? [todayEntry.plan?.name, todayEntry.week?.label].filter(Boolean).join(" · ")
    : undefined;

  return (
    <div className="calendar-view">
      <PageHeader title="Calendar" subtitle={headerSubtitle} onOpenSettings={onOpenSettings} />

      {plans.length === 0 && <p className="muted">No workout plans imported yet.</p>}

      <div className="calendar-key" aria-label="Calendar color key">
        <span><i className="calendar-key__swatch calendar-key__swatch--logged" />Workout logged</span>
        <span><i className="calendar-key__swatch calendar-key__swatch--new" />New 1RM</span>
        <span><i className="calendar-key__swatch calendar-key__swatch--failed" />1RM, no gain</span>
        <span><i className="calendar-key__swatch calendar-key__swatch--today" />Today</span>
        <span><i className="calendar-key__swatch calendar-key__swatch--rest" />Rest</span>
      </div>

      <div className="month-card">
        <div className="month-grid__header">
          <button type="button" className="link-button" onClick={() => goToMonth(-1)}>
            Prev
          </button>
          <h2>
            {MONTH_LABELS[viewMonth]} {viewYear}
          </h2>
          <button type="button" className="link-button" onClick={() => goToMonth(1)}>
            Next
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setViewYear(now.getFullYear());
              setViewMonth(now.getMonth());
              setSelectedDate(today);
            }}
          >
            Today
          </button>
        </div>

        <div className="month-grid">
          {WEEKDAY_LABELS.map((label) => (
            <div className="month-grid__weekday" key={label}>
              {label}
            </div>
          ))}
          {gridDates.map((dateISO) => {
            const inMonth = dateISO.startsWith(currentMonthPrefix);
            const entry = entriesByDate.get(dateISO);
            const customWorkout = customWorkoutsByDate.get(dateISO);
            const isManualRest = manualRestDates.has(dateISO);
            const hasLogged = Boolean(entry) || Boolean(customWorkout);
            const isRest = inMonth && !hasLogged && (isManualRest || defaultRestWeekdays.includes(weekdayOfISO(dateISO)));
            const isTrainingDay = inMonth && hasLogged;
            const oneRmOutcome = inMonth ? oneRepMaxOutcomeByDate.get(dateISO) : undefined;
            const isOneRepMaxTestDay = Boolean(oneRmOutcome);
            const isCompleted = customWorkout?.status === "completed" || entry?.calendarDay.status === "completed";
            const classes = [
              "month-grid__cell",
              inMonth ? "" : "month-grid__cell--outside",
              isRest ? "month-grid__cell--rest" : "",
              isCompleted ? "month-grid__cell--logged" : "",
              oneRmOutcome === "newMax" ? "month-grid__cell--1rm-new" : "",
              oneRmOutcome === "noImprovement" ? "month-grid__cell--1rm-failed" : "",
              dateISO === today ? "month-grid__cell--today" : "",
              dateISO === selectedDate ? "month-grid__cell--selected" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <button
                type="button"
                key={dateISO}
                className={classes}
                onClick={() => setSelectedDate(dateISO === selectedDate ? null : dateISO)}
              >
                <span className="month-grid__daynum">{dayOfMonthOf(dateISO)}</span>
                {(isTrainingDay || isRest) && (
                  <span
                    className={
                      isOneRepMaxTestDay
                        ? "month-grid__badge month-grid__badge--1rm"
                        : isTrainingDay
                          ? "month-grid__badge month-grid__badge--training"
                          : "month-grid__badge month-grid__badge--rest"
                    }
                  >
                    {isOneRepMaxTestDay ? <IconTrophy /> : isTrainingDay ? <IconDumbbell /> : <IconMoon />}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="month-grid__legend">
          <span>
            <IconDumbbell /> Training
          </span>
          <span>
            <IconMoon /> Rest
          </span>
          <span>
            <IconTrophy /> 1RM test
          </span>
        </div>
      </div>

      {todayEntry ? (
        <div className="today-card">
          <div className="goal-row">
            <span className="label">
              Today · {todayEntry.day.label.includes("·") ? todayEntry.day.label.split("·")[1].trim() : todayEntry.day.label}
            </span>
            <span className="val">{[todayEntry.week?.label, todayEntry.day.label.split("·")[0].trim()].filter(Boolean).join(", ")}</span>
          </div>
          {todayExerciseSummary && <p className="today-card__footnote">{todayExerciseSummary}</p>}
          <button type="button" className="success" disabled>
            Workout complete
          </button>
        </div>
      ) : (
        schedules.length > 0 && (
          <div className="today-card">
            <button type="button" className="primary" onClick={() => setShowLogSheet(true)}>
              Log Workout
            </button>
          </div>
        )
      )}

      <StrengthStrip refreshSignal={refreshSignal} />

      {showLogSheet && (
        <LogWorkoutSheet
          onClose={() => setShowLogSheet(false)}
          onSelectDay={onSelectDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={refreshAll}
        />
      )}

      {selectedDate && (
        <Sheet onClose={() => setSelectedDate(null)}>
            <DayDetail
              dateISO={selectedDate}
              entry={selectedEntry}
              customWorkout={selectedCustomWorkout}
              isManualRest={selectedIsManualRest}
              onSelectDay={onSelectDay}
              onBuildFromScratch={onBuildFromScratch}
              onChanged={refreshAll}
              onClose={() => setSelectedDate(null)}
              onNavigateToImport={onNavigateToImport}
            />
        </Sheet>
      )}
    </div>
  );
}

interface DayDetailProps {
  dateISO: string;
  entry: GridEntry | undefined;
  customWorkout: CustomWorkoutRecord | undefined;
  isManualRest: boolean;
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (dateISO: string) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
  onNavigateToImport: () => void;
}

/** "Build from scratch" / "continue your from-scratch workout" — shown on every kind of day. */
function FromScratchControls({
  dateISO,
  customWorkout,
  onBuildFromScratch,
}: {
  dateISO: string;
  customWorkout: CustomWorkoutRecord | undefined;
  onBuildFromScratch: (dateISO: string) => void;
}) {
  if (customWorkout) {
    return (
      <button type="button" className="primary" onClick={() => onBuildFromScratch(dateISO)}>
        {customWorkout.status === "completed"
          ? "Open your from-scratch workout"
          : "Continue your from-scratch workout"}
      </button>
    );
  }
  return (
    <button type="button" className="btn-toggle" onClick={() => onBuildFromScratch(dateISO)}>
      Build a workout from scratch
    </button>
  );
}

/**
 * Shell that always renders regardless of whether this date has a logged
 * workout — the header and the always-on Nutrition + daily check-in sections
 * are unconditional. Workout-specific behavior lives in DayWorkoutDetail
 * below and only mounts when entry exists. The standalone
 * "1RM test" toggle used to live here too (Phase D2) — it moved to
 * CustomWorkoutView, since that's where an independent test day actually
 * gets logged.
 */
function DayDetail({
  dateISO,
  entry,
  customWorkout,
  isManualRest,
  onSelectDay,
  onBuildFromScratch,
  onChanged,
  onClose,
  onNavigateToImport,
}: DayDetailProps) {
  // Bumped whenever NutritionView logs something, so the NutritionSummary
  // card above it (which has no other way to know its data changed) knows
  // to refetch.
  const [nutritionRefresh, setNutritionRefresh] = useState(0);

  return (
    <div className="day-detail">
      <div className="day-detail__header">
        <div className="day-detail__title">
          <strong>{formatDateLong(dateISO)}</strong>
          {entry && (
            <p className="muted">
              {[entry.week?.label, entry.day.label].filter(Boolean).join(" ")}
            </p>
          )}
        </div>
        <button type="button" className="page-header__menu-btn" aria-label="Close" onClick={onClose}>
          <IconX width={18} height={18} />
        </button>
      </div>

      <NutritionSummary date={dateISO} refreshSignal={nutritionRefresh} />

      <section className="check-in-section">
        <h3>Nutrition</h3>
        <NutritionView date={dateISO} onChanged={() => setNutritionRefresh((n) => n + 1)} />
      </section>

      {entry && (
        <DayWorkoutDetail
          dateISO={dateISO}
          entry={entry}
          customWorkout={customWorkout}
          isManualRest={isManualRest}
          onSelectDay={onSelectDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={onChanged}
        />
      )}

      {!entry && (
        <div className="day-detail__no-plan">
          {isManualRest ? (
            <div className="day-detail__manual-rest">
              <p className="muted">You've marked this a rest day.</p>
              <button
                type="button"
                className="link-button"
                onClick={() => void removeManualRestDay(dateISO).then(onChanged)}
              >
                Remove rest day
              </button>
            </div>
          ) : (
            <div className="day-detail__manual-rest">
              <p className="muted">No workout logged for this day.</p>
              <button
                type="button"
                className="link-button"
                onClick={() => void addManualRestDay(dateISO).then(onChanged)}
              >
                Mark as rest day
              </button>
            </div>
          )}
          <FromScratchControls dateISO={dateISO} customWorkout={customWorkout} onBuildFromScratch={onBuildFromScratch} />
          <div className="calendar-view__toolbar">
            <button type="button" className="link-button" onClick={onNavigateToImport}>
              Go to Import
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DayWorkoutDetailProps {
  dateISO: string;
  entry: GridEntry;
  customWorkout: CustomWorkoutRecord | undefined;
  isManualRest: boolean;
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (dateISO: string) => void;
  onChanged: () => Promise<void>;
}

/** A logged plan workout on this date. Only logged days reach the grid, so there is nothing left to reschedule here. */
function DayWorkoutDetail({
  dateISO,
  entry,
  customWorkout,
  isManualRest,
  onSelectDay,
  onBuildFromScratch,
  onChanged,
}: DayWorkoutDetailProps) {
  const { calendarDay, day, plan } = entry;

  async function handleRemoveRestDay() {
    await removeManualRestDay(dateISO);
    await onChanged();
  }

  const dayLabel = [entry.week?.label, day.label].filter(Boolean).join(" ") || "this workout";

  return (
    <>
      <span className={`badge badge--${calendarDay.status}`}>{calendarDay.status}</span>

      {isManualRest && (
        <div className="overlap-warning">
          <strong>You've marked this a rest day.</strong>
          <button type="button" className="link-button" onClick={() => void handleRemoveRestDay()}>
            Remove rest day
          </button>
        </div>
      )}

      {!customWorkout && (
        <button type="button" className="primary" onClick={() => onSelectDay(day.id)}>
          Open this workout
        </button>
      )}

      {customWorkout && (
        <>
          <FromScratchControls
            dateISO={dateISO}
            customWorkout={customWorkout}
            onBuildFromScratch={onBuildFromScratch}
          />
          <button type="button" className="link-button" onClick={() => onSelectDay(day.id)}>
            Open the plan workout ({dayLabel}) instead
          </button>
        </>
      )}

      {!customWorkout && (
        <FromScratchControls dateISO={dateISO} customWorkout={undefined} onBuildFromScratch={onBuildFromScratch} />
      )}

      {plan && <PlanStartingMaxes planId={plan.id} />}
    </>
  );
}
