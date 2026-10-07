import { useEffect, useRef, useState } from "react";
import type { BodyWeightEntryRecord, GoalSettingsRecord } from "../lib/db/schema";
import { getGoalSettings } from "../lib/db/goals";
import { computeDailyTotals, getLogEntriesForDate, type DailyTotals } from "../lib/db/nutrition";
import { getSupplementLogEntriesForDate } from "../lib/db/supplements";
import { getWaterEntry } from "../lib/db/water";
import { getBodyWeightEntry, getRollingAverage, logBodyWeight } from "../lib/db/bodyWeight";
import { calculateAge } from "../lib/dateUtils";
import { calculateBMR, calculateTDEE } from "../lib/tdee";
import { computeMicronutrientRollup, getDriProfile, type MicroRollupRow } from "../lib/db/micronutrientRollup";
import { MicronutrientList } from "./MicronutrientList";
import { IconChevronDown } from "./icons";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface MacroBarProps {
  label: string;
  amount: number;
  goal: number;
  colorVar: string;
}

function MacroBar({ label, amount, goal, colorVar }: MacroBarProps) {
  const pct = goal > 0 ? Math.min(100, Math.round((amount / goal) * 100)) : 0;
  return (
    <div className="nutrition-summary__bar">
      <div className="goal-row">
        <span className="nutrition-summary__bar-label">{label}</span>
        <span className="val">
          {round1(amount)} / {round1(goal)}
        </span>
      </div>
      <div className="goal-card__bar">
        <div className="goal-card__bar-fill" style={{ width: `${pct}%`, background: `var(${colorVar})` }} />
      </div>
    </div>
  );
}

interface WeightWidgetProps {
  weightEntry: BodyWeightEntryRecord | undefined;
  rollingAverageLbs: number | null;
  onSave: (weightLbs: number) => void;
}

/** Compact bodyweight entry pinned to the summary card's top-right corner — auto-saves on blur rather than a separate Save button, so it stays out of the way of the card's real focus (calories/macros). */
function WeightWidget({ weightEntry, rollingAverageLbs, onSave }: WeightWidgetProps) {
  const [input, setInput] = useState(weightEntry ? String(weightEntry.weightLbs) : "");

  useEffect(() => {
    setInput(weightEntry ? String(weightEntry.weightLbs) : "");
  }, [weightEntry]);

  function handleBlur() {
    const value = parseFloat(input);
    if (!Number.isFinite(value) || value <= 0) return;
    if (weightEntry && value === weightEntry.weightLbs) return;
    onSave(value);
  }

  return (
    <div className="nutrition-summary__weight">
      <span className="nutrition-summary__weight-label">Weight</span>
      <input
        type="number"
        inputMode="decimal"
        min="0"
        step="0.1"
        value={input}
        onChange={(e) => setInput(e.target.value)}
        onBlur={handleBlur}
        placeholder="lbs"
        className="nutrition-summary__weight-input"
      />
      {rollingAverageLbs != null && <span className="nutrition-summary__weight-avg">{rollingAverageLbs} avg</span>}
    </div>
  );
}

interface Props {
  /** The date this card summarizes — the calendar day being viewed, not necessarily today. */
  date: string;
  /** Bumped by the parent whenever food/water/weight logging elsewhere in the day panel changes this date's data, since this card has no other way to know to refetch. */
  refreshSignal?: number;
}

const emptyTotals: DailyTotals = { protein: 0, calories: 0, carbs: 0, fat: 0 };

/**
 * Read-only calorie ring + protein/carbs/fat/water bars for one day, sitting
 * above the meal log in the day-detail panel. All figures are computed the
 * same way GoalsView computes "today" — TDEE-derived calorie target, goals
 * from GoalSettingsRecord — just parameterized on whichever date is open
 * instead of being locked to todayISO().
 */
export function NutritionSummary({ date, refreshSignal }: Props) {
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const [goals, setGoals] = useState<GoalSettingsRecord | null>(null);
  const [totals, setTotals] = useState<DailyTotals>(emptyTotals);
  const [waterOz, setWaterOz] = useState(0);
  const [rollingWeightLbs, setRollingWeightLbs] = useState<number | null>(null);
  const [weightEntry, setWeightEntry] = useState<BodyWeightEntryRecord | undefined>(undefined);
  const [microRows, setMicroRows] = useState<MicroRollupRow[]>([]);
  const [microEntryCount, setMicroEntryCount] = useState(0);
  const [hasDriProfile, setHasDriProfile] = useState(false);
  const [microOpen, setMicroOpen] = useState(false);

  async function refresh() {
    const d = date;
    const [g, entries, water, rollingWeight, weight, driProfile, supplementEntries] = await Promise.all([
      getGoalSettings(),
      getLogEntriesForDate(d),
      getWaterEntry(d),
      getRollingAverage(d, 7),
      getBodyWeightEntry(d),
      getDriProfile(d),
      getSupplementLogEntriesForDate(d),
    ]);
    if (dateRef.current !== d) return;
    setMicroRows(computeMicronutrientRollup(entries, driProfile, supplementEntries));
    setMicroEntryCount(entries.length);
    setHasDriProfile(driProfile !== null);
    setGoals(g);
    setTotals(computeDailyTotals(entries));
    setWaterOz(water?.ounces ?? 0);
    setRollingWeightLbs(rollingWeight?.averageLbs ?? null);
    setWeightEntry(weight);
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, refreshSignal]);

  async function handleSaveWeight(weightLbs: number) {
    await logBodyWeight(date, weightLbs);
    await refresh();
  }

  if (!goals) return null;

  const tdeeReady =
    goals.tdeeDateOfBirth != null &&
    goals.tdeeSex != null &&
    goals.tdeeHeightIn != null &&
    goals.tdeeActivityMultiplier != null;
  const maintenanceCalories =
    tdeeReady && rollingWeightLbs != null
      ? calculateTDEE(
          calculateBMR(rollingWeightLbs, goals.tdeeHeightIn!, calculateAge(goals.tdeeDateOfBirth!, date), goals.tdeeSex!),
          goals.tdeeActivityMultiplier!,
        )
      : null;

  const ringPct = maintenanceCalories ? Math.min(100, (totals.calories / maintenanceCalories) * 100) : 0;
  const ringOffset = RING_CIRCUMFERENCE * (1 - ringPct / 100);
  const remaining = maintenanceCalories != null ? Math.max(0, Math.round(maintenanceCalories - totals.calories)) : null;
  const ringGoalLabel = maintenanceCalories != null ? `of ${maintenanceCalories}` : tdeeReady ? "log bodyweight" : "set up TDEE";

  const waterGoalOz = goals.waterGoalGal * 128;

  return (
    <div className="nutrition-summary">
      <div className="nutrition-summary__top">
        <div className="nutrition-summary__hero">
          <div className="nutrition-summary__ring">
            <svg width="108" height="108" viewBox="0 0 108 108">
              <circle cx="54" cy="54" r={RING_RADIUS} fill="none" stroke="var(--surface-raised)" strokeWidth="10" />
              {maintenanceCalories != null && (
                <circle
                  cx="54"
                  cy="54"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 54 54)"
                />
              )}
            </svg>
            <div className="nutrition-summary__ring-center">
              <span className="nutrition-summary__ring-value">{Math.round(totals.calories)}</span>
              <span className="nutrition-summary__ring-goal">{ringGoalLabel}</span>
            </div>
          </div>
          <div className="nutrition-summary__hero-text">
            <span className="nutrition-summary__hero-label">Remaining today</span>
            <span className="nutrition-summary__hero-value">
              {remaining ?? "—"}
              <span className="nutrition-summary__hero-unit"> kcal</span>
            </span>
          </div>
        </div>

        <WeightWidget weightEntry={weightEntry} rollingAverageLbs={rollingWeightLbs} onSave={(w) => void handleSaveWeight(w)} />
      </div>

      <div className="nutrition-summary__bars">
        <MacroBar label="Protein" amount={totals.protein} goal={goals.proteinGoalG} colorVar="--nutrition-protein" />
        <MacroBar label="Carbs" amount={totals.carbs} goal={goals.carbsGoalG} colorVar="--nutrition-carbs" />
        <MacroBar label="Fat" amount={totals.fat} goal={goals.fatGoalG} colorVar="--nutrition-fat" />
        <MacroBar label="Water (oz)" amount={waterOz} goal={waterGoalOz} colorVar="--nutrition-water" />
      </div>

      <div className="log-row-card">
        <button
          type="button"
          className="log-row-card__header log-row-card__header--button"
          aria-expanded={microOpen}
          onClick={() => setMicroOpen((v) => !v)}
        >
          <span className="log-row-card__label">Micronutrients</span>
          <span className={microOpen ? "log-row-card__chevron log-row-card__chevron--open" : "log-row-card__chevron"}>
            <IconChevronDown width={16} height={16} />
          </span>
        </button>
        {microOpen && <MicronutrientList rows={microRows} entryCount={microEntryCount} hasProfile={hasDriProfile} />}
      </div>
    </div>
  );
}
