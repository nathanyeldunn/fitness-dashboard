import { useEffect, useMemo, useRef, useState } from "react";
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
  computeScheduleEndDate,
  findOverlappingSchedules,
  findRippleCandidate,
  getCalendarDaysInRange,
  getCalendarDaysOnDate,
  getCalendarSettings,
  getManualRestDays,
  getPlanSchedules,
  getScheduleActualRange,
  markDayStatus,
  moveCalendarDay,
  removeCalendarDay,
  removeManualRestDay,
  rescheduleToStartDate,
  schedulePlan,
  shiftScheduleForward,
  updateScheduleRestWeekdays,
  type RippleCandidate,
  type ScheduleOverlap,
} from "../lib/db/calendar";
import { getCustomWorkoutsInRange } from "../lib/db/customWorkouts";
import { getOneRepMaxTestOutcomes, type OneRepMaxTestOutcome } from "../lib/db/trainingMaxes";
import { PlanStartingMaxes } from "./PlanStartingMaxes";
import { NutritionSummary } from "./NutritionSummary";
import { NutritionView } from "./NutritionView";
import { WeekdayPicker } from "./WeekdayPicker";
import { WEEKDAY_LABELS } from "../lib/weekdays";
import { IconDumbbell, IconMoon, IconTrophy, IconX } from "./icons";
import { PageHeader } from "./PageHeader";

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

  // Swipe-down-to-close on the sheet's drag handle: the sheet follows the
  // finger while dragging, then either closes (past the threshold) or snaps
  // back, matching a native bottom-sheet feel. Only the handle is a drag
  // target, so scrolling the sheet's own content is never hijacked. The live
  // drag is applied directly to the DOM (not React state) — a re-render per
  // pointermove is expensive enough to visibly stall the whole calendar tree.
  const sheetRef = useRef<HTMLDivElement>(null);
  const sheetDragStartY = useRef<number | null>(null);

  function handleSheetDragStart(e: React.PointerEvent<HTMLDivElement>) {
    sheetDragStartY.current = e.clientY;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // No-op: capture is a nice-to-have (keeps the drag tracking outside the
      // handle's bounds) — pointermove/pointerup still fire without it.
    }
  }

  function handleSheetDragMove(e: React.PointerEvent<HTMLDivElement>) {
    if (sheetDragStartY.current === null || !sheetRef.current) return;
    const delta = Math.max(0, e.clientY - sheetDragStartY.current);
    sheetRef.current.style.transition = "none";
    sheetRef.current.style.transform = delta ? `translateY(${delta}px)` : "";
  }

  function handleSheetDragEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (sheetDragStartY.current === null) return;
    const delta = Math.max(0, e.clientY - sheetDragStartY.current);
    sheetDragStartY.current = null;
    if (sheetRef.current) {
      sheetRef.current.style.transition = "";
      sheetRef.current.style.transform = "";
    }
    if (delta > 90) setSelectedDate(null);
  }

  const [showSchedule, setShowSchedule] = useState(false);
  const [pickPlanId, setPickPlanId] = useState("");
  const [pickStartDate, setPickStartDate] = useState("");
  const [pickRestWeekdays, setPickRestWeekdays] = useState<number[]>([]);
  const [pickOverlaps, setPickOverlaps] = useState<ScheduleOverlap[]>([]);

  const [isScheduling, setIsScheduling] = useState(false);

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
      getCalendarDaysInRange(rangeStart, rangeEnd),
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

    // When two placements land on one date (e.g. a rest day still sitting on a
    // date a workout was moved onto), keep the one that matters most to show.
    const rank = (entry: GridEntry): number => {
      if (entry.calendarDay.status === "completed") return 4;
      if (entry.calendarDay.status === "missed") return 3;
      if (entry.day.kind === "training") return 2;
      return 1; // rest
    };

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
      const existing = next.get(cd.scheduledDate);
      if (!existing || rank(candidate) > rank(existing)) next.set(cd.scheduledDate, candidate);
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

  useEffect(() => {
    if (!pickPlanId || !pickStartDate) {
      setPickOverlaps([]);
      return;
    }
    let cancelled = false;
    void computeScheduleEndDate(pickPlanId, pickStartDate).then(async (endDate) => {
      const overlaps = await findOverlappingSchedules(pickStartDate, endDate);
      if (!cancelled) setPickOverlaps(overlaps);
    });
    return () => {
      cancelled = true;
    };
  }, [pickPlanId, pickStartDate]);

  async function refreshAll() {
    const { plans: p, schedules: s } = await loadStaticData();
    await loadGrid(p, s);
  }

  useEffect(() => {
    if (refreshSignal !== undefined) void refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshSignal]);

  // The earliest/latest date actually covered by a real scheduled plan day —
  // used to gate the "no explicit entry here, infer training/rest" fallback
  // below so it only fills gaps *within* an active plan's span (e.g. a rest
  // weekday the spreadsheet itself skipped) rather than inferring a day type
  // for dates nothing was ever scheduled on.
  const scheduledSpan = useMemo(() => {
    const dates = [...entriesByDate.keys()];
    if (dates.length === 0) return null;
    return { min: dates.reduce((a, b) => (a < b ? a : b)), max: dates.reduce((a, b) => (a > b ? a : b)) };
  }, [entriesByDate]);

  const today = todayISO();
  const todayEntry = entriesByDate.get(today);
  const todayDayIdForSummary = todayEntry?.day.kind === "training" ? todayEntry.day.id : null;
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

  /** Opens the existing schedule-a-plan form pre-filled with a specific day's date, triggered from that day's panel. */
  function handleScheduleHere(dateISO: string) {
    setSelectedDate(null);
    setPickStartDate(dateISO);
    setShowSchedule(true);
  }

  async function handleSchedule() {
    if (!pickPlanId || !pickStartDate || isScheduling) return;
    setIsScheduling(true);
    try {
      await schedulePlan(pickPlanId, pickStartDate, pickRestWeekdays);
      const [y, m] = pickStartDate.split("-").map(Number);
      setShowSchedule(false);
      setPickPlanId("");
      setPickStartDate("");
      setPickRestWeekdays([]);
      setPickOverlaps([]);
      setViewYear(y);
      setViewMonth(m - 1);
      await refreshAll();
    } finally {
      setIsScheduling(false);
    }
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

      {showSchedule && (
        <div className="calendar-view__panel">
          <label className="calendar-view__field">
            Plan
            <select value={pickPlanId} onChange={(e) => setPickPlanId(e.target.value)}>
              <option value="">Choose a plan…</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label className="calendar-view__field">
            Start date
            <input type="date" value={pickStartDate} onChange={(e) => setPickStartDate(e.target.value)} />
          </label>
          {pickOverlaps.length > 0 && (
            <div className="overlap-warning">
              <strong>Overlaps with {pickOverlaps.length === 1 ? "an existing schedule" : "existing schedules"}:</strong>
              <ul>
                {pickOverlaps.map(({ schedule, rangeStart, rangeEnd }) => (
                  <li key={schedule.id}>
                    {plans.find((p) => p.id === schedule.planId)?.name ?? "Unknown plan"} ({formatDateLong(rangeStart)}
                    {" – "}
                    {formatDateLong(rangeEnd)})
                  </li>
                ))}
              </ul>
              <p className="muted">
                You can still schedule it, but on the overlapping dates only one plan's day will show on the
                calendar grid — which one isn't guaranteed. Best to adjust a start date or shift one of them.
              </p>
            </div>
          )}
          <div className="calendar-view__field">
            <span>Rest days</span>
            <WeekdayPicker value={pickRestWeekdays} onChange={setPickRestWeekdays} />
            <p className="muted">
              Leave blank to use the plan's own rest-day placement as written. Pin weekdays instead to force rest
              there — training days stay in order and slide into the days around it.
            </p>
            {defaultRestWeekdays.length > 0 && pickRestWeekdays.length === 0 && (
              <button type="button" className="link-button" onClick={() => setPickRestWeekdays(defaultRestWeekdays)}>
                Use default ({defaultRestWeekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")})
              </button>
            )}
          </div>
          {pickPlanId && <PlanStartingMaxes planId={pickPlanId} />}
          <button
            type="button"
            className="primary"
            onClick={() => void handleSchedule()}
            disabled={!pickPlanId || !pickStartDate || isScheduling}
          >
            {isScheduling ? "Scheduling…" : "Schedule"}
          </button>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setShowSchedule(false);
              setPickPlanId("");
              setPickStartDate("");
              setPickRestWeekdays([]);
              setPickOverlaps([]);
            }}
          >
            Cancel
          </button>
        </div>
      )}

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
            const isWithinScheduledSpan = Boolean(scheduledSpan) && dateISO >= scheduledSpan!.min && dateISO <= scheduledSpan!.max;
            const isDefaultRest =
              !entry &&
              !customWorkout &&
              !isManualRest &&
              isWithinScheduledSpan &&
              defaultRestWeekdays.includes(weekdayOfISO(dateISO));
            const isRest = inMonth && ((entry && entry.day.kind === "rest") || isManualRest || isDefaultRest);
            const isTrainingDay = inMonth && !isRest && (Boolean(entry) || Boolean(customWorkout) || isWithinScheduledSpan);
            const oneRmOutcome = inMonth ? oneRepMaxOutcomeByDate.get(dateISO) : undefined;
            const isOneRepMaxTestDay = Boolean(oneRmOutcome);
            const isCompleted = customWorkout?.status === "completed" || entry?.calendarDay.status === "completed";
            const statusClass = entry && entry.calendarDay.status !== "completed" ? `month-grid__cell--${entry.calendarDay.status}` : "";
            const classes = [
              "month-grid__cell",
              inMonth ? "" : "month-grid__cell--outside",
              isRest ? "month-grid__cell--rest" : "",
              isCompleted ? "month-grid__cell--logged" : "",
              oneRmOutcome === "newMax" ? "month-grid__cell--1rm-new" : "",
              oneRmOutcome === "noImprovement" ? "month-grid__cell--1rm-failed" : "",
              dateISO === today ? "month-grid__cell--today" : "",
              dateISO === selectedDate ? "month-grid__cell--selected" : "",
              statusClass,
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

      {todayEntry && todayEntry.day.kind === "training" && (
        <div className="today-card">
          <div className="goal-row">
            <span className="label">
              Today · {todayEntry.day.label.includes("·") ? todayEntry.day.label.split("·")[1].trim() : todayEntry.day.label}
            </span>
            <span className="val">{[todayEntry.week?.label, todayEntry.day.label.split("·")[0].trim()].filter(Boolean).join(", ")}</span>
          </div>
          {todayExerciseSummary && <p className="today-card__footnote">{todayExerciseSummary}</p>}
          {todayEntry.calendarDay.status === "completed" ? (
            <button type="button" className="success" disabled>
              Workout complete
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => onSelectDay(todayEntry.day.id)}>
              Start Workout
            </button>
          )}
        </div>
      )}

      {selectedDate && (
        <div className="day-sheet-backdrop" onClick={() => setSelectedDate(null)}>
          <div className="day-sheet" ref={sheetRef} onClick={(e) => e.stopPropagation()}>
            <div
              className="day-sheet__handle"
              onPointerDown={handleSheetDragStart}
              onPointerMove={handleSheetDragMove}
              onPointerUp={handleSheetDragEnd}
              onPointerCancel={handleSheetDragEnd}
            />
            <DayDetail
              dateISO={selectedDate}
              entry={selectedEntry}
              customWorkout={selectedCustomWorkout}
              isManualRest={selectedIsManualRest}
              hasPlans={plans.length > 0}
              onSelectDay={onSelectDay}
              onBuildFromScratch={onBuildFromScratch}
              onChanged={refreshAll}
              onClose={() => setSelectedDate(null)}
              onScheduleHere={handleScheduleHere}
              onNavigateToImport={onNavigateToImport}
            />
          </div>
        </div>
      )}
    </div>
  );
}

interface DayDetailProps {
  dateISO: string;
  entry: GridEntry | undefined;
  customWorkout: CustomWorkoutRecord | undefined;
  isManualRest: boolean;
  hasPlans: boolean;
  onSelectDay: (dayId: string) => void;
  onBuildFromScratch: (dateISO: string) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
  onScheduleHere: (dateISO: string) => void;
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
 * Shell that always renders regardless of whether this date has a scheduled
 * workout — the header and the always-on Nutrition + daily check-in sections
 * are unconditional. All workout-specific behavior (status, mark missed,
 * shift/move/remove, rest-day editing, training maxes) lives in
 * DayWorkoutDetail below and only mounts when entry exists. The standalone
 * "1RM test" toggle used to live here too (Phase D2) — it moved to
 * CustomWorkoutView, since that's where an independent test day actually
 * gets logged.
 */
function DayDetail({
  dateISO,
  entry,
  customWorkout,
  isManualRest,
  hasPlans,
  onSelectDay,
  onBuildFromScratch,
  onChanged,
  onClose,
  onScheduleHere,
  onNavigateToImport,
}: DayDetailProps) {
  // Lives here, not in DayWorkoutDetail below, because "Shift from here" can
  // move the shifted day off this date entirely (shifting today's own day
  // forward), which unmounts DayWorkoutDetail before a ripple prompt set
  // there would ever render. DayDetail stays mounted for as long as the
  // day-sheet itself is open, so the prompt survives that transition.
  const [rippleCandidate, setRippleCandidate] = useState<RippleCandidate | null>(null);
  const [ripplePending, setRipplePending] = useState(false);
  // Bumped whenever NutritionView logs something, so the NutritionSummary
  // card above it (which has no other way to know its data changed) knows
  // to refetch.
  const [nutritionRefresh, setNutritionRefresh] = useState(0);

  useEffect(() => {
    setRippleCandidate(null);
  }, [dateISO]);

  async function handleShifted(scheduleId: string, oldEnd: string) {
    setRippleCandidate(await findRippleCandidate(scheduleId, oldEnd));
  }

  async function handleAcceptRipple() {
    if (!rippleCandidate) return;
    setRipplePending(true);
    try {
      const { scheduleId, newStartDate } = rippleCandidate;
      const oldRange = await getScheduleActualRange(scheduleId);
      await rescheduleToStartDate(scheduleId, newStartDate);
      await onChanged();
      setRippleCandidate(oldRange ? await findRippleCandidate(scheduleId, oldRange.end) : null);
    } finally {
      setRipplePending(false);
    }
  }

  function handleDeclineRipple() {
    setRippleCandidate(null);
  }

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

      {rippleCandidate && (
        <div className="overlap-warning">
          <strong>
            This pushes into {rippleCandidate.planName} — shift it back by {rippleCandidate.shiftDays}{" "}
            {rippleCandidate.shiftDays === 1 ? "day" : "days"} too?
          </strong>
          <div className="schedule-day__shift">
            <button type="button" className="link-button" disabled={ripplePending} onClick={() => void handleAcceptRipple()}>
              Yes, shift it too
            </button>
            <button type="button" className="link-button" disabled={ripplePending} onClick={handleDeclineRipple}>
              No, leave it
            </button>
          </div>
        </div>
      )}

      {entry && (
        <DayWorkoutDetail
          dateISO={dateISO}
          entry={entry}
          customWorkout={customWorkout}
          isManualRest={isManualRest}
          onSelectDay={onSelectDay}
          onBuildFromScratch={onBuildFromScratch}
          onChanged={onChanged}
          onClose={onClose}
          onShifted={handleShifted}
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
              <p className="muted">No workout scheduled for this day.</p>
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
            {hasPlans && (
              <button type="button" onClick={() => onScheduleHere(dateISO)}>
                Schedule a plan starting here
              </button>
            )}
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
  onClose: () => void;
  /** Called after a successful "Shift from here" so the parent DayDetail (which survives this day moving off the viewed date) can check for a ripple into the next plan. */
  onShifted: (scheduleId: string, oldEnd: string) => Promise<void>;
}

function DayWorkoutDetail({
  dateISO,
  entry,
  customWorkout,
  isManualRest,
  onSelectDay,
  onBuildFromScratch,
  onChanged,
  onClose,
  onShifted,
}: DayWorkoutDetailProps) {
  const { calendarDay, day, schedule, plan } = entry;
  const [editingRestDays, setEditingRestDays] = useState(false);
  const [restWeekdaysDraft, setRestWeekdaysDraft] = useState<number[]>(schedule?.restWeekdays ?? []);
  const [shifting, setShifting] = useState(false);
  const [shiftAmount, setShiftAmount] = useState("7");
  const [moving, setMoving] = useState(false);
  const [moveDate, setMoveDate] = useState(dateISO);
  const [moveCollision, setMoveCollision] = useState<{ day: DayRecord; plan: PlanRecord | undefined } | null>(null);
  const [confirmRemoveDay, setConfirmRemoveDay] = useState(false);

  useEffect(() => {
    setEditingRestDays(false);
    setRestWeekdaysDraft(schedule?.restWeekdays ?? []);
    setShifting(false);
    setShiftAmount("7");
    setMoving(false);
    setMoveDate(dateISO);
    setMoveCollision(null);
    setConfirmRemoveDay(false);
  }, [dateISO, schedule?.restWeekdays]);

  useEffect(() => {
    if (!moving) return;
    let cancelled = false;
    void (async () => {
      const rows = await getCalendarDaysOnDate(moveDate);
      const collision = rows.find((r) => r.id !== calendarDay.id);
      if (!collision) {
        if (!cancelled) setMoveCollision(null);
        return;
      }
      const [collidingDay, collidingSchedule] = await Promise.all([
        db.days.get(collision.dayId),
        db.planSchedules.get(collision.planScheduleId),
      ]);
      const collidingPlan = collidingSchedule ? await db.plans.get(collidingSchedule.planId) : undefined;
      if (!cancelled) setMoveCollision(collidingDay ? { day: collidingDay, plan: collidingPlan } : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [moving, moveDate, calendarDay.id]);

  async function handleMarkMissed() {
    await markDayStatus(calendarDay.id, "missed");
    await onChanged();
  }

  async function handleConfirmShift() {
    if (!schedule) return;
    const shiftDays = parseInt(shiftAmount, 10);
    if (!Number.isFinite(shiftDays) || shiftDays <= 0) return;
    const oldRange = await getScheduleActualRange(schedule.id);
    await shiftScheduleForward(schedule.id, dateISO, shiftDays);
    setShifting(false);
    await onChanged();
    if (oldRange) await onShifted(schedule.id, oldRange.end);
  }

  async function handleConfirmMove() {
    await moveCalendarDay(calendarDay.id, moveDate);
    setMoving(false);
    onClose();
    await onChanged();
  }

  async function handleRemoveDay() {
    await removeCalendarDay(calendarDay.id);
    setConfirmRemoveDay(false);
    onClose();
    await onChanged();
  }

  async function handleSaveRestDays() {
    if (!schedule) return;
    await updateScheduleRestWeekdays(schedule.id, restWeekdaysDraft);
    setEditingRestDays(false);
    await onChanged();
  }

  async function handleMakeRestDay() {
    await addManualRestDay(dateISO);
    await onChanged();
  }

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
          {day.kind === "training" && (
            <p className="muted">
              {dayLabel} is still scheduled here — move it to another date below, or log it anyway.
            </p>
          )}
          <button type="button" className="link-button" onClick={() => void handleRemoveRestDay()}>
            Remove rest day
          </button>
        </div>
      )}

      {day.kind === "training" && !customWorkout && (
        <button type="button" className="primary" onClick={() => onSelectDay(day.id)}>
          Log this workout
        </button>
      )}

      {customWorkout && (
        <>
          <FromScratchControls
            dateISO={dateISO}
            customWorkout={customWorkout}
            onBuildFromScratch={onBuildFromScratch}
          />
          {day.kind === "training" && (
            <button type="button" className="link-button" onClick={() => onSelectDay(day.id)}>
              Use the scheduled workout ({dayLabel}) instead
            </button>
          )}
        </>
      )}

      {!customWorkout && (
        <FromScratchControls dateISO={dateISO} customWorkout={undefined} onBuildFromScratch={onBuildFromScratch} />
      )}

      {calendarDay.status !== "completed" && (
        <div className="day-detail__actions">
          <button type="button" className="btn-toggle btn-toggle--sm" onClick={() => void handleMarkMissed()}>
            Mark missed
          </button>
          {shifting ? (
            <span className="schedule-day__shift">
              shift this day + everything after by
              <input
                className="schedule-day__shift-input"
                type="number"
                inputMode="numeric"
                min={1}
                value={shiftAmount}
                onChange={(e) => setShiftAmount(e.target.value)}
              />
              days
              <button type="button" className="link-button" onClick={() => void handleConfirmShift()}>
                Confirm
              </button>
              <button type="button" className="link-button" onClick={() => setShifting(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn-toggle btn-toggle--sm"
              aria-pressed={shifting}
              onClick={() => setShifting(true)}
            >
              Shift from here
            </button>
          )}
          {moving ? (
            <span className="schedule-day__shift">
              move this day to
              <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
              <button type="button" className="link-button" onClick={() => void handleConfirmMove()}>
                Confirm
              </button>
              <button type="button" className="link-button" onClick={() => setMoving(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn-toggle btn-toggle--sm"
              aria-pressed={moving}
              onClick={() => setMoving(true)}
            >
              Move this day
            </button>
          )}
          {confirmRemoveDay ? (
            <span className="schedule-day__shift">
              Remove from the calendar? Only this day — nothing else shifts.
              <button type="button" className="destructive" onClick={() => void handleRemoveDay()}>
                Confirm
              </button>
              <button type="button" className="link-button" onClick={() => setConfirmRemoveDay(false)}>
                Cancel
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="btn-toggle btn-toggle--sm"
              aria-pressed={confirmRemoveDay}
              onClick={() => setConfirmRemoveDay(true)}
            >
              Remove this day
            </button>
          )}
          {day.kind === "training" && !isManualRest && (
            <button type="button" className="btn-toggle btn-toggle--sm" onClick={() => void handleMakeRestDay()}>
              Make this a rest day
            </button>
          )}
          {moving && moveCollision && (
            <p className="overlap-warning">
              {formatDateLong(moveDate)} already has "{moveCollision.day.label}"
              {moveCollision.plan ? ` from ${moveCollision.plan.name}` : ""} — moving here won't remove it, only one
              will show on the grid.
            </p>
          )}
        </div>
      )}

      {schedule && (
        <div className="day-detail__rest-days">
          {editingRestDays ? (
            <>
              <WeekdayPicker value={restWeekdaysDraft} onChange={setRestWeekdaysDraft} />
              <button type="button" onClick={() => void handleSaveRestDays()}>
                Save
              </button>
              <button type="button" className="link-button" onClick={() => setEditingRestDays(false)}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <span className="muted">
                {plan?.name}'s rest days:{" "}
                {schedule.restWeekdays.length > 0
                  ? schedule.restWeekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")
                  : "as written in the plan"}
              </span>
              <button type="button" className="link-button" onClick={() => setEditingRestDays(true)}>
                Edit
              </button>
            </>
          )}
        </div>
      )}

      {plan && <PlanStartingMaxes planId={plan.id} />}
    </>
  );
}


