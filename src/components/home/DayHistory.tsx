import { useEffect, useState } from "react";
import { getBodyWeightEntry } from "../../lib/db/bodyWeight";
import type { CalendarCell } from "../../lib/db/calendarCells";
import { addManualRestDay, isManualRestDay, removeManualRestDay } from "../../lib/db/calendar";
import type { SleepEntryRecord, SupplementLogEntryRecord, SupplementRecord, WaterLogEntryRecord } from "../../lib/db/schema";
import { getSupplementLogEntriesForDate, getSupplements } from "../../lib/db/supplements";
import { getNutritionSnapshot, type NutritionSnapshot } from "../../lib/db/todayNutrition";
import { getWaterEntry } from "../../lib/db/water";
import { getRecoveryEntriesInRange } from "../../lib/db/recovery";
import { getSleepEntry } from "../../lib/db/sleep";
import { getWorkoutHistory, type WorkoutHistoryEntry } from "../../lib/db/workoutHistory";

function formatLong(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
}

function formatDuration(ms: number | null): string | null {
  if (ms === null) return null;
  const mins = Math.max(0, Math.round(ms / 60000));
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

interface DayData {
  workouts: WorkoutHistoryEntry[];
  manualRest: boolean;
  nutrition: NutritionSnapshot;
  water: WaterLogEntryRecord | undefined;
  supplements: SupplementRecord[];
  supplementEntries: SupplementLogEntryRecord[];
  weight: number | null;
  sleep: SleepEntryRecord | undefined;
  cardioMin: number;
  saunaMin: number;
}

export function DayHistory({
  date,
  cell,
  version,
  onOpenWorkout,
  onOpenRecovery,
  onRestChanged,
  trainingOnly = false,
}: {
  date: string;
  cell: CalendarCell | undefined;
  version: number;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  onOpenRecovery?: (date: string) => void;
  onRestChanged: () => void;
  /** Leave out the nutrition, water, body and recovery summary (the Training tab). */
  trainingOnly?: boolean;
}) {
  const [data, setData] = useState<DayData | null>(null);
  const [local, setLocal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getWorkoutHistory(),
      isManualRestDay(date),
      getNutritionSnapshot(date),
      getWaterEntry(date),
      getSupplements(),
      getSupplementLogEntriesForDate(date),
      getBodyWeightEntry(date),
      getSleepEntry(date),
      getRecoveryEntriesInRange(date, date),
    ]).then(([history, manualRest, nutrition, water, supplements, supplementEntries, weight, sleep, recovery]) => {
      if (cancelled) return;
      setData({
        workouts: history.filter((h) => h.date === date),
        manualRest,
        nutrition,
        water,
        supplements,
        supplementEntries,
        weight: weight?.weightLbs ?? null,
        sleep,
        cardioMin: recovery.find((r) => r.kind === "cardio")?.minutes ?? 0,
        saunaMin: recovery.find((r) => r.kind === "sauna")?.minutes ?? 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [date, version, local]);

  if (!data) return null;
  const { workouts, manualRest, nutrition, water, supplements, supplementEntries, weight, sleep, cardioMin, saunaMin } = data;
  const { totals, goals, calorieGoal } = nutrition;
  const proteinPct = Math.min(100, goals.proteinGoalG > 0 ? (totals.protein / goals.proteinGoalG) * 100 : 0);
  const logged = totals.calories > 0 || totals.protein > 0;
  const waterOz = water?.ounces ?? 0;
  const waterGoalOz = goals.waterGoalGal * 128;
  const takenIds = new Set(supplementEntries.map((e) => e.supplementId));
  const skipped = supplements.filter((s) => !takenIds.has(s.id));
  const supplementLine =
    supplementEntries.length === 0
      ? "Not logged"
      : skipped.length === 0
        ? "Taken"
        : `Skipped ${skipped.map((s) => s.name).join(", ")}`;

  async function toggleRest() {
    if (manualRest) await removeManualRestDay(date);
    else await addManualRestDay(date);
    setLocal((n) => n + 1);
    onRestChanged();
  }

  return (
    <section className="expanded__card">
      <div className="expanded__row">
        <h3>{formatLong(date)}</h3>
        {!trainingOnly && <span className="muted">Day history</span>}
      </div>

      {workouts.length > 0 ? (
        workouts.map((w) => (
          <button
            key={w.dayId ?? w.customWorkoutId}
            type="button"
            className="expanded__exbtn dh__workout"
            onClick={() => onOpenWorkout({ dayId: w.dayId, customWorkoutId: w.customWorkoutId })}
          >
            <span className="expanded__row">
              <span className="expanded__ex">{w.title}</span>
              <span className="dh__open">Open ›</span>
            </span>
            <span className="expanded__row expanded__sub">
              <span>
                {[w.dayId ? "Plan" : (w.templateName ?? "From scratch"), formatDuration(w.durationMs), `${Math.round(w.volumeLoad).toLocaleString()} lb`]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {w.prCount > 0 && <span className="expanded__pill expanded__pill--ok">{w.prCount} PR{w.prCount === 1 ? "" : "s"}</span>}
            </span>
          </button>
        ))
      ) : (
        <div className="expanded__row">
          <div>
            <div className="expanded__ex">
              {manualRest || cell?.isRest ? "Rest day" : cell?.mark === "flex" ? "Flex rest day" : cell?.mark === "missed" ? "Missed training day" : "No workout logged"}
            </div>
          </div>
          {(manualRest || !cell?.isRest) && (
            <button type="button" className="link-button" onClick={() => void toggleRest()}>
              {manualRest ? "Remove rest day" : "Mark as rest day"}
            </button>
          )}
        </div>
      )}

      {!trainingOnly && (
      <>
      <div className="dh__section">
        <div className="expanded__row">
          <span className="dh__label">Nutrition</span>
          <span className="muted">
            {logged ? `${Math.round(totals.calories).toLocaleString()}${calorieGoal ? ` / ${Math.round(calorieGoal).toLocaleString()}` : ""} kcal` : "Nothing logged"}
          </span>
        </div>
        <div className="expanded__row">
          <span>
            Protein {Math.round(totals.protein)} / {goals.proteinGoalG} g
          </span>
        </div>
        <div className="dh__bar">
          <i style={{ width: `${proteinPct}%` }} />
        </div>
        {logged && (
          <span className="muted">
            Carbs {Math.round(totals.carbs)} g · Fat {Math.round(totals.fat)} g
          </span>
        )}
      </div>

      <div className="dh__section">
        <div className="expanded__row">
          <span>Water</span>
          <span className={waterOz > 0 ? "" : "muted"}>{waterOz > 0 ? `${Math.round(waterOz)} / ${Math.round(waterGoalOz)} oz` : "Not logged"}</span>
        </div>
        <div className="expanded__row">
          <span>Supplements</span>
          <span className={supplementEntries.length > 0 ? "" : "muted"}>{supplementLine}</span>
        </div>
        <div className="expanded__row">
          <span>Bodyweight</span>
          <span className={weight !== null ? "" : "muted"}>{weight !== null ? `${weight} lb` : "Not logged"}</span>
        </div>
        <div className="expanded__row">
          <span>Sleep</span>
          <span className={sleep ? "" : "muted"}>
            {sleep ? `${Math.floor(sleep.durationMin / 60)}h ${String(Math.round(sleep.durationMin % 60)).padStart(2, "0")}m${sleep.rested !== null ? ` · ${sleep.rested}/10` : ""}` : "Not logged"}
          </span>
        </div>
        <div className="expanded__row">
          <span>Cardio</span>
          <span className={cardioMin > 0 ? "" : "muted"}>{cardioMin > 0 ? `${Math.round(cardioMin)} min` : "Not logged"}</span>
        </div>
        <div className="expanded__row">
          <span>Sauna</span>
          <span className={saunaMin > 0 ? "" : "muted"}>{saunaMin > 0 ? `${Math.round(saunaMin)} min` : "Not logged"}</span>
        </div>
        {onOpenRecovery && (
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => onOpenRecovery(date)}>
            <span>Log sleep, cardio or sauna</span>
            <span className="muted">›</span>
          </button>
        )}
      </div>
      </>
      )}
    </section>
  );
}
