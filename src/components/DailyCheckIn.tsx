import { useEffect, useRef, useState } from "react";
import type { BodyWeightEntryRecord, SupplementLogRecord, SupplementRecord, WaterLogEntryRecord } from "../lib/db/schema";
import { deleteBodyWeightEntry, getBodyWeightEntry, getRollingAverage, logBodyWeight, type RollingAverage } from "../lib/db/bodyWeight";
import { deleteWaterEntry, getWaterEntry, logWater } from "../lib/db/water";
import {
  clearSupplementLog,
  getSupplementLog,
  getSupplements,
  logSupplementsFullyTaken,
  logSupplementsWithSkips,
} from "../lib/db/supplements";

interface Props {
  date: string;
  /** Notified after every load/mutation, so a parent showing its own compact summary of this same date (e.g. the calendar day panel) can refetch and stay in sync. Optional since not every caller needs it. */
  onChanged?: () => void;
}

export function DailyCheckIn({ date, onChanged }: Props) {
  // Same race-safety pattern as DailyFoodLog: refresh() always reads
  // dateRef.current, and bails if the date has moved on by the time an
  // in-flight query resolves, so a slow save never overwrites a newer view.
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const [weightEntry, setWeightEntry] = useState<BodyWeightEntryRecord | undefined>(undefined);
  const [weightInput, setWeightInput] = useState("");
  const [rollingAverage, setRollingAverage] = useState<RollingAverage | null>(null);

  const [waterEntry, setWaterEntry] = useState<WaterLogEntryRecord | undefined>(undefined);
  const [waterInput, setWaterInput] = useState("");

  const [supplements, setSupplements] = useState<SupplementRecord[]>([]);
  const [supplementLog, setSupplementLog] = useState<SupplementLogRecord | undefined>(undefined);

  const [showChecklist, setShowChecklist] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  async function refresh() {
    const d = dateRef.current;
    const [weight, avg, water, supList, supLog] = await Promise.all([
      getBodyWeightEntry(d),
      getRollingAverage(d),
      getWaterEntry(d),
      getSupplements(),
      getSupplementLog(d),
    ]);
    if (dateRef.current !== d) return;
    setWeightEntry(weight);
    setWeightInput(weight ? String(weight.weightLbs) : "");
    setRollingAverage(avg);
    setWaterEntry(water);
    setWaterInput(water ? String(water.ounces) : "");
    setSupplements(supList);
    setSupplementLog(supLog);
    onChanged?.();
  }

  useEffect(() => {
    setShowChecklist(false);
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  async function handleSaveWeight() {
    const w = parseFloat(weightInput);
    if (!Number.isFinite(w) || w <= 0) return;
    await logBodyWeight(date, w);
    await refresh();
  }

  async function handleClearWeight() {
    await deleteBodyWeightEntry(date);
    await refresh();
  }

  async function handleSaveWater() {
    const oz = parseFloat(waterInput);
    if (!Number.isFinite(oz) || oz <= 0) return;
    await logWater(date, oz);
    await refresh();
  }

  async function handleClearWater() {
    await deleteWaterEntry(date);
    await refresh();
  }

  async function handleTookAll() {
    await logSupplementsFullyTaken(date);
    await refresh();
  }

  async function handleClearSupplementLog() {
    await clearSupplementLog(date);
    await refresh();
  }

  function openChecklist() {
    const skippedNames = new Set(supplementLog?.skippedSupplementNames ?? []);
    setCheckedIds(new Set(supplements.filter((s) => !skippedNames.has(s.name)).map((s) => s.id)));
    setShowChecklist(true);
  }

  function toggleChecked(id: string) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSaveChecklist() {
    const skippedNames = supplements.filter((s) => !checkedIds.has(s.id)).map((s) => s.name);
    await logSupplementsWithSkips(date, skippedNames);
    setShowChecklist(false);
    await refresh();
  }

  const parsedWeight = parseFloat(weightInput);
  const weightValid = Number.isFinite(parsedWeight) && parsedWeight > 0;

  const parsedWater = parseFloat(waterInput);
  const waterValid = Number.isFinite(parsedWater) && parsedWater > 0;

  return (
    <div className="daily-check-in">
      <section className="check-in-section">
        <h3>Bodyweight</h3>
        <div className="check-in-weight-row">
          <input
            type="number"
            min="0"
            step="0.1"
            value={weightInput}
            onChange={(e) => setWeightInput(e.target.value)}
            placeholder="lbs"
          />
          <button type="button" onClick={() => void handleSaveWeight()} disabled={!weightValid}>
            {weightEntry ? "Update" : "Save"}
          </button>
          {weightEntry && (
            <button type="button" className="link-button" onClick={() => void handleClearWeight()}>
              Clear
            </button>
          )}
        </div>
        {rollingAverage && (
          <p className="muted">
            7-day average: {rollingAverage.averageLbs} lbs ({rollingAverage.daysCounted} day
            {rollingAverage.daysCounted === 1 ? "" : "s"} logged)
          </p>
        )}
      </section>

      <section className="check-in-section">
        <h3>Water</h3>
        <div className="check-in-weight-row">
          <input
            type="number"
            min="0"
            step="1"
            value={waterInput}
            onChange={(e) => setWaterInput(e.target.value)}
            placeholder="oz"
          />
          <button type="button" onClick={() => void handleSaveWater()} disabled={!waterValid}>
            {waterEntry ? "Update" : "Save"}
          </button>
          {waterEntry && (
            <button type="button" className="link-button" onClick={() => void handleClearWater()}>
              Clear
            </button>
          )}
        </div>
      </section>

      <section className="check-in-section">
        <h3>Supplements</h3>
        {supplements.length === 0 ? (
          <p className="muted">No supplements added yet.</p>
        ) : (
          <>
            {supplementLog ? (
              <p>
                {supplementLog.skippedSupplementNames.length === 0
                  ? "✓ Took everything today."
                  : `Logged — skipped: ${supplementLog.skippedSupplementNames.join(", ")}`}{" "}
                <button type="button" className="link-button" onClick={() => void handleClearSupplementLog()}>
                  Clear
                </button>
              </p>
            ) : (
              <button type="button" className="primary" onClick={() => void handleTookAll()}>
                Took my supplements
              </button>
            )}
            <div>
              <button
                type="button"
                className="link-button"
                onClick={() => (showChecklist ? setShowChecklist(false) : openChecklist())}
              >
                {showChecklist ? "Hide full list" : "Show full list"}
              </button>
            </div>
            {showChecklist && (
              <div className="check-in-checklist">
                <ul className="check-in-checklist__list">
                  {supplements.map((s) => (
                    <li key={s.id}>
                      <label>
                        <input type="checkbox" checked={checkedIds.has(s.id)} onChange={() => toggleChecked(s.id)} />
                        {s.name}
                      </label>
                    </li>
                  ))}
                </ul>
                <button type="button" className="primary" onClick={() => void handleSaveChecklist()}>
                  Save
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
