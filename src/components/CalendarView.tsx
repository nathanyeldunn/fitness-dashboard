import { useEffect, useMemo, useRef, useState } from "react";
import { db } from "../lib/db/database";
import { addDaysISO, todayISO, weekdayOfISO } from "../lib/dateUtils";
import type {
  CalendarDayRecord,
  DayRecord,
  FoodLogEntryRecord,
  PlanRecord,
  PlanScheduleRecord,
  SupplementLogRecord,
  WeekRecord,
} from "../lib/db/schema";
import {
  computeScheduleEndDate,
  findOverlappingSchedules,
  getCalendarDaysInRange,
  getCalendarDaysOnDate,
  getCalendarSettings,
  getPlanSchedules,
  markDayStatus,
  moveCalendarDay,
  removeCalendarDay,
  schedulePlan,
  setDefaultRestWeekdays,
  shiftScheduleForward,
  unschedulePlan,
  updateScheduleRestWeekdays,
  type ScheduleOverlap,
} from "../lib/db/calendar";
import { computeDailyTotals, getLogEntriesForDate, getLogEntriesInRange, type DailyTotals } from "../lib/db/nutrition";
import { getBodyWeightEntriesInRange } from "../lib/db/bodyWeight";
import { getSupplementLogsInRange } from "../lib/db/supplements";
import { PlanStartingMaxes } from "./PlanStartingMaxes";
import { NutritionView } from "./NutritionView";
import { DailyCheckIn } from "./DailyCheckIn";
import { IndependentOneRepMaxTests } from "./IndependentOneRepMaxTests";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface Props {
  onSelectDay: (dayId: string) => void;
  onNavigateToImport: () => void;
  /** Bump this (e.g. on returning from the full-screen WorkoutLogView) to force the grid's cached status badges to refetch. */
  refreshSignal?: number;
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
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

/** Click order is preserved (not sorted) — it's the priority order used to fill weeks with fewer rest days. */
function toggleWeekday(list: number[], day: number): number[] {
  return list.includes(day) ? list.filter((d) => d !== day) : [...list, day];
}

function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="weekday-picker">
      <div className="weekday-picker__buttons">
        {WEEKDAY_LABELS.map((label, i) => (
          <button
            type="button"
            key={label}
            className={value.includes(i) ? "weekday-picker__day weekday-picker__day--active" : "weekday-picker__day"}
            onClick={() => onChange(toggleWeekday(value, i))}
          >
            {label}
          </button>
        ))}
      </div>
      {value.length > 0 && (
        <p className="weekday-picker__priority muted">
          Priority: {value.map((d) => WEEKDAY_LABELS[d]).join(" → ")} — weeks with fewer rest days use only the
          highest-priority ones.
        </p>
      )}
    </div>
  );
}

interface GridEntry {
  calendarDay: CalendarDayRecord;
  day: DayRecord;
  week: WeekRecord | undefined;
  schedule: PlanScheduleRecord | undefined;
  plan: PlanRecord | undefined;
}

export function CalendarView({ onSelectDay, onNavigateToImport, refreshSignal }: Props) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());

  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [schedules, setSchedules] = useState<PlanScheduleRecord[]>([]);
  const [defaultRestWeekdays, setDefaultRestWeekdaysState] = useState<number[]>([]);
  const [entriesByDate, setEntriesByDate] = useState<Map<string, GridEntry>>(new Map());
  const [nutritionByDate, setNutritionByDate] = useState<Map<string, DailyTotals>>(new Map());
  const [weightByDate, setWeightByDate] = useState<Map<string, number>>(new Map());
  const [supplementsByDate, setSupplementsByDate] = useState<Map<string, SupplementLogRecord>>(new Map());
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

  const [showSettings, setShowSettings] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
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
    const calDays = await getCalendarDaysInRange(rangeStart, rangeEnd);
    const dayIds = calDays.map((c) => c.dayId);
    const days = dayIds.length > 0 ? await db.days.where("id").anyOf(dayIds).toArray() : [];
    const weekIds = [...new Set(days.map((d) => d.weekId))];
    const weeks = weekIds.length > 0 ? await db.weeks.where("id").anyOf(weekIds).toArray() : [];

    const dayById = new Map(days.map((d) => [d.id, d]));
    const weekById = new Map(weeks.map((w) => [w.id, w]));
    const scheduleById = new Map(scheduleList.map((s) => [s.id, s]));
    const planById = new Map(planList.map((p) => [p.id, p]));

    const next = new Map<string, GridEntry>();
    for (const cd of calDays) {
      const day = dayById.get(cd.dayId);
      if (!day) continue;
      const schedule = scheduleById.get(cd.planScheduleId);
      next.set(cd.scheduledDate, {
        calendarDay: cd,
        day,
        week: weekById.get(day.weekId),
        schedule,
        plan: schedule ? planById.get(schedule.planId) : undefined,
      });
    }
    setEntriesByDate(next);
  }

  /** Independent of loadGrid/loadStaticData above — purely additive, never touches workout-schedule state. */
  async function loadNutrition() {
    const rangeStart = gridDates[0];
    const rangeEnd = gridDates[gridDates.length - 1];
    const entries = await getLogEntriesInRange(rangeStart, rangeEnd);
    const entriesByLoggedDate = new Map<string, FoodLogEntryRecord[]>();
    for (const e of entries) {
      const list = entriesByLoggedDate.get(e.loggedDate) ?? [];
      list.push(e);
      entriesByLoggedDate.set(e.loggedDate, list);
    }
    const totals = new Map<string, DailyTotals>();
    for (const [date, dateEntries] of entriesByLoggedDate) {
      totals.set(date, computeDailyTotals(dateEntries));
    }
    setNutritionByDate(totals);
  }

  /** Independent of loadGrid/loadNutrition above — its own state, its own effect, never touches workout-schedule state. */
  async function loadBodyWeight() {
    const rangeStart = gridDates[0];
    const rangeEnd = gridDates[gridDates.length - 1];
    const entries = await getBodyWeightEntriesInRange(rangeStart, rangeEnd);
    setWeightByDate(new Map(entries.map((e) => [e.loggedDate, e.weightLbs])));
  }

  /** Same independent pattern as loadNutrition/loadBodyWeight. */
  async function loadSupplements() {
    const rangeStart = gridDates[0];
    const rangeEnd = gridDates[gridDates.length - 1];
    const logs = await getSupplementLogsInRange(rangeStart, rangeEnd);
    setSupplementsByDate(new Map(logs.map((l) => [l.loggedDate, l])));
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
    void loadNutrition();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridDates]);

  useEffect(() => {
    void loadBodyWeight();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gridDates]);

  useEffect(() => {
    void loadSupplements();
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

  /** Keeps the grid cells' compact badges (protein/weight/supplements) in sync with edits made inside an open day panel. */
  async function refreshBadges() {
    await Promise.all([loadNutrition(), loadBodyWeight(), loadSupplements()]);
  }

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

  async function handleSaveDefault() {
    await setDefaultRestWeekdays(defaultRestWeekdays);
  }

  async function handleRemoveSchedule(planScheduleId: string) {
    await unschedulePlan(planScheduleId);
    setConfirmRemove(null);
    if (selectedDate && entriesByDate.get(selectedDate)?.schedule?.id === planScheduleId) {
      setSelectedDate(null);
    }
    await refreshAll();
  }

  const selectedEntry = selectedDate ? entriesByDate.get(selectedDate) : undefined;
  const today = todayISO();
  const currentMonthPrefix = `${viewYear}-${pad2(viewMonth + 1)}`;

  return (
    <div className="calendar-view">
      <div className="calendar-view__toolbar">
        <button type="button" onClick={() => setShowSchedule((v) => !v)}>
          {showSchedule ? "Cancel" : "+ Schedule a plan"}
        </button>
        <button type="button" className="link-button" onClick={() => setShowSettings((v) => !v)}>
          {showSettings ? "Hide" : "Show"} default rest days
        </button>
        <button type="button" className="link-button" onClick={() => setShowManage((v) => !v)}>
          {showManage ? "Hide" : "Manage"} scheduled plans
        </button>
      </div>

      {plans.length === 0 && <p className="muted">No workout plans imported yet.</p>}

      {showManage && (
        <div className="calendar-view__panel">
          {schedules.length === 0 && <p className="muted">No plans scheduled yet.</p>}
          {schedules.map((s) => {
            const plan = plans.find((p) => p.id === s.planId);
            return (
              <div className="scheduled-plan-row" key={s.id}>
                <span>
                  <strong>{plan?.name ?? "Unknown plan"}</strong>{" "}
                  <span className="muted">
                    · starts {formatDateLong(s.startDate)} · rest days:{" "}
                    {s.restWeekdays.length > 0 ? s.restWeekdays.map((d) => WEEKDAY_LABELS[d]).join(", ") : "as written in the plan"}
                  </span>
                </span>
                {confirmRemove === s.id ? (
                  <span className="scheduled-plan-row__confirm">
                    Remove from calendar? Logged workouts and training maxes are kept.
                    <button type="button" onClick={() => void handleRemoveSchedule(s.id)}>
                      confirm
                    </button>
                    <button type="button" className="link-button" onClick={() => setConfirmRemove(null)}>
                      cancel
                    </button>
                  </span>
                ) : (
                  <button type="button" className="link-button" onClick={() => setConfirmRemove(s.id)}>
                    remove from calendar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showSettings && (
        <div className="calendar-view__panel">
          <WeekdayPicker value={defaultRestWeekdays} onChange={setDefaultRestWeekdaysState} />
          <button type="button" onClick={() => void handleSaveDefault()}>
            Save default
          </button>
        </div>
      )}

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
        </div>
      )}

      <div className="month-grid__header">
        <button type="button" className="link-button" onClick={() => goToMonth(-1)}>
          ← Prev
        </button>
        <h2>
          {MONTH_LABELS[viewMonth]} {viewYear}
        </h2>
        <button type="button" className="link-button" onClick={() => goToMonth(1)}>
          Next →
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
          const isDefaultRest = !entry && defaultRestWeekdays.includes(weekdayOfISO(dateISO));
          const classes = [
            "month-grid__cell",
            inMonth ? "" : "month-grid__cell--outside",
            dateISO === today ? "month-grid__cell--today" : "",
            dateISO === selectedDate ? "month-grid__cell--selected" : "",
            entry ? `month-grid__cell--${entry.calendarDay.status}` : "",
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
              {entry && (
                <span className={entry.day.kind === "rest" ? "month-grid__label month-grid__label--rest" : "month-grid__label"}>
                  {entry.day.kind === "rest" ? "Rest" : entry.day.label}
                </span>
              )}
              {!entry && isDefaultRest && <span className="month-grid__label month-grid__label--rest">Rest</span>}
              {nutritionByDate.has(dateISO) && (
                <span className="month-grid__nutrition">{Math.round(nutritionByDate.get(dateISO)!.protein)}g protein</span>
              )}
              {weightByDate.has(dateISO) && (
                <span className="month-grid__nutrition">{weightByDate.get(dateISO)} lbs</span>
              )}
              {supplementsByDate.has(dateISO) && (
                <span className="month-grid__nutrition">
                  {supplementsByDate.get(dateISO)!.skippedSupplementNames.length === 0
                    ? "✓ supplements"
                    : "supplements (partial)"}
                </span>
              )}
            </button>
          );
        })}
      </div>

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
              hasPlans={plans.length > 0}
              onSelectDay={onSelectDay}
              onChanged={refreshAll}
              onClose={() => setSelectedDate(null)}
              onScheduleHere={handleScheduleHere}
              onNavigateToImport={onNavigateToImport}
              onBadgesChanged={refreshBadges}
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
  hasPlans: boolean;
  onSelectDay: (dayId: string) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
  onScheduleHere: (dateISO: string) => void;
  onNavigateToImport: () => void;
  onBadgesChanged: () => Promise<void>;
}

/**
 * Shell that always renders regardless of whether this date has a scheduled
 * workout — the header, the compact nutrition/weight/supplements summaries,
 * and the expandable actions (nutrition, daily check-in, independent 1RM
 * test) are all unconditional. All workout-specific behavior (status, mark
 * missed, shift/move/remove, rest-day editing, training maxes) lives in
 * DayWorkoutDetail below, untouched, and only mounts when entry exists.
 */
function DayDetail({
  dateISO,
  entry,
  hasPlans,
  onSelectDay,
  onChanged,
  onClose,
  onScheduleHere,
  onNavigateToImport,
  onBadgesChanged,
}: DayDetailProps) {
  const [showNutrition, setShowNutrition] = useState(false);
  const [show1RMTest, setShow1RMTest] = useState(false);

  // Bumped whenever the interactive nutrition/check-in sections below load
  // or mutate data, so the compact summaries above (which fetch their own
  // data independently) refetch and stay in sync instead of going stale
  // while this same panel is open. Also tells the parent grid to refresh its
  // own badges for the same reason.
  const [summaryRefreshKey, setSummaryRefreshKey] = useState(0);
  const bumpSummaryRefresh = () => {
    setSummaryRefreshKey((k) => k + 1);
    void onBadgesChanged();
  };

  // Collapse every expandable section back to the compact view whenever a
  // different day is selected, so the panel always opens compact-by-default.
  useEffect(() => {
    setShowNutrition(false);
    setShow1RMTest(false);
  }, [dateISO]);

  return (
    <div className="day-detail">
      <div className="day-detail__header">
        <div>
          <strong>{formatDateLong(dateISO)}</strong>
          {entry && (
            <p className="muted">
              {entry.plan?.name} · {entry.week?.label} · {entry.day.label}
            </p>
          )}
        </div>
        <button type="button" className="link-button" onClick={onClose}>
          close
        </button>
      </div>

      <DayNutrition dateISO={dateISO} refreshKey={summaryRefreshKey} />

      <div className="day-detail__quick-actions">
        <button type="button" className="link-button" onClick={() => setShowNutrition((v) => !v)}>
          {showNutrition ? "Hide nutrition" : "+ Add / view nutrition"}
        </button>
        <button type="button" className="link-button" onClick={() => setShow1RMTest((v) => !v)}>
          {show1RMTest ? "Hide 1RM test" : "+ Log independent 1RM test"}
        </button>
      </div>

      {showNutrition && (
        <div className="calendar-view__panel">
          <NutritionView date={dateISO} onChanged={bumpSummaryRefresh} />
        </div>
      )}

      <div className="calendar-view__panel">
        <DailyCheckIn date={dateISO} onChanged={bumpSummaryRefresh} />
      </div>

      {show1RMTest && (
        <div className="calendar-view__panel">
          <IndependentOneRepMaxTests />
        </div>
      )}

      {entry && (
        <DayWorkoutDetail dateISO={dateISO} entry={entry} onSelectDay={onSelectDay} onChanged={onChanged} onClose={onClose} />
      )}

      {!entry && (
        <div className="day-detail__no-plan">
          <p className="muted">No workout scheduled for this day.</p>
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
  onSelectDay: (dayId: string) => void;
  onChanged: () => Promise<void>;
  onClose: () => void;
}

function DayWorkoutDetail({ dateISO, entry, onSelectDay, onChanged, onClose }: DayWorkoutDetailProps) {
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
    await shiftScheduleForward(schedule.id, dateISO, shiftDays);
    setShifting(false);
    await onChanged();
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

  return (
    <>
      <span className={`badge badge--${calendarDay.status}`}>{calendarDay.status}</span>

      {day.kind === "training" && (
        <button type="button" className="primary" onClick={() => onSelectDay(day.id)}>
          Log this workout
        </button>
      )}

      {calendarDay.status !== "completed" && (
        <div className="day-detail__actions">
          <button type="button" onClick={() => void handleMarkMissed()}>
            Mark missed
          </button>
          {shifting ? (
            <span className="schedule-day__shift">
              shift this day + everything after by
              <input
                className="schedule-day__shift-input"
                type="number"
                min={1}
                value={shiftAmount}
                onChange={(e) => setShiftAmount(e.target.value)}
              />
              days
              <button type="button" className="link-button" onClick={() => void handleConfirmShift()}>
                confirm
              </button>
              <button type="button" className="link-button" onClick={() => setShifting(false)}>
                cancel
              </button>
            </span>
          ) : (
            <button type="button" className="link-button" onClick={() => setShifting(true)}>
              Shift from here
            </button>
          )}
          {moving ? (
            <span className="schedule-day__shift">
              move this day to
              <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} />
              <button type="button" className="link-button" onClick={() => void handleConfirmMove()}>
                confirm
              </button>
              <button type="button" className="link-button" onClick={() => setMoving(false)}>
                cancel
              </button>
            </span>
          ) : (
            <button type="button" className="link-button" onClick={() => setMoving(true)}>
              Move this day
            </button>
          )}
          {confirmRemoveDay ? (
            <span className="schedule-day__shift">
              Remove from the calendar? Only this day — nothing else shifts.
              <button type="button" onClick={() => void handleRemoveDay()}>
                confirm
              </button>
              <button type="button" className="link-button" onClick={() => setConfirmRemoveDay(false)}>
                cancel
              </button>
            </span>
          ) : (
            <button type="button" className="link-button" onClick={() => setConfirmRemoveDay(true)}>
              Remove this day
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
                edit
              </button>
            </>
          )}
        </div>
      )}

      {plan && <PlanStartingMaxes planId={plan.id} />}
    </>
  );
}

/**
 * Self-contained: fetches and renders its own data, touches none of DayDetail's
 * state or handlers. Renders regardless of whether the date has a scheduled
 * workout. refreshKey is bumped by DayDetail whenever the interactive
 * nutrition section below logs or edits something, so this compact summary
 * refetches instead of going stale while the panel stays open.
 */
function DayNutrition({ dateISO, refreshKey }: { dateISO: string; refreshKey: number }) {
  const [entries, setEntries] = useState<FoodLogEntryRecord[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setEntries(null);
    void getLogEntriesForDate(dateISO).then((e) => {
      if (!cancelled) setEntries(e);
    });
    return () => {
      cancelled = true;
    };
  }, [dateISO, refreshKey]);

  if (entries === null) return null;
  if (entries.length === 0) {
    return <p className="muted day-detail__nutrition">No food logged this day.</p>;
  }

  const totals = computeDailyTotals(entries);
  return (
    <div className="day-detail__nutrition">
      <strong>Nutrition:</strong> {round1(totals.protein)}g protein · {round1(totals.calories)} cal ·{" "}
      {round1(totals.carbs)}g carbs · {round1(totals.fat)}g fat
    </div>
  );
}

