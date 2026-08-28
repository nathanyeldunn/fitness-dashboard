import { useEffect, useRef, useState } from "react";
import type { FoodLogEntryRecord, RecipeRecord } from "../lib/db/schema";
import {
  computeDailyTotals,
  deleteLogEntry,
  getAllRecipes,
  getLogEntriesForDate,
  logFood,
  logQuickFood,
  updateLogEntryServings,
} from "../lib/db/nutrition";
import { FoodSearch } from "./FoodSearch";

const PROTEIN_GOAL_LOW = 170;
const PROTEIN_GOAL_HIGH = 180;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

interface Props {
  date: string;
  /** Notified after every successful load/mutation, so a parent showing its own compact summary of this same date (e.g. the calendar day panel) can refetch and stay in sync. Optional since not every caller needs it. */
  onChanged?: () => void;
}

export function DailyFoodLog({ date, onChanged }: Props) {
  const [entries, setEntries] = useState<FoodLogEntryRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [showQuickLookup, setShowQuickLookup] = useState(false);

  // Same race-safety pattern as before: a mutation's refresh() reads
  // dateRef.current (kept current via the effect below) rather than the
  // `date` prop closed over when the handler was created, so a slow save
  // can never overwrite a since-navigated-to day's view.
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  async function refresh() {
    const [e, r] = await Promise.all([getLogEntriesForDate(dateRef.current), getAllRecipes()]);
    setEntries(e);
    setRecipes(r);
    onChanged?.();
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  async function handleLog(recipe: RecipeRecord) {
    await logFood(recipe, date, 1);
    setShowPicker(false);
    await refresh();
  }

  async function handleQuickLog(description: string, _grams: number, macros: { protein: number; calories: number; carbs: number; fat: number }) {
    await logQuickFood(description, macros, date);
    setShowQuickLookup(false);
    await refresh();
  }

  async function handleServingsChange(entryId: string, value: string) {
    const servings = parseFloat(value);
    if (!Number.isFinite(servings) || servings <= 0) return;
    await updateLogEntryServings(entryId, servings);
    await refresh();
  }

  async function handleRemove(entryId: string) {
    await deleteLogEntry(entryId);
    await refresh();
  }

  const totals = computeDailyTotals(entries);

  return (
    <div className="daily-food-log">
      <div className="daily-totals">
        <div className={`daily-totals__protein ${totals.protein >= PROTEIN_GOAL_LOW ? "daily-totals__protein--met" : ""}`}>
          <strong>{round1(totals.protein)}g</strong> protein
          <span className="muted"> (goal {PROTEIN_GOAL_LOW}-{PROTEIN_GOAL_HIGH}g+)</span>
        </div>
        <div className="daily-totals__row">
          <span>{round1(totals.calories)} cal</span>
          <span>{round1(totals.carbs)}g carbs</span>
          <span>{round1(totals.fat)}g fat</span>
        </div>
      </div>

      <div className="calendar-view__toolbar">
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showPicker}
          onClick={() => {
            setShowPicker((v) => !v);
            setShowQuickLookup(false);
          }}
        >
          Log recipe
        </button>
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showQuickLookup}
          onClick={() => {
            setShowQuickLookup((v) => !v);
            setShowPicker(false);
          }}
        >
          Quick lookup
        </button>
      </div>

      {showQuickLookup && (
        <div className="calendar-view__panel">
          <FoodSearch confirmLabel="Log to this day" onConfirm={handleQuickLog} />
        </div>
      )}

      {showPicker && (
        <div className="calendar-view__panel">
          {recipes.length === 0 ? (
            <p className="muted">No recipes yet — add one in the Recipes tab first.</p>
          ) : (
            <ul className="picker__list">
              {recipes.map((r) => (
                <li key={r.id}>
                  <button type="button" className="picker__item" onClick={() => void handleLog(r)}>
                    {r.name}
                    <span className="muted">
                      {" "}
                      · {r.proteinPerServing}g protein · {r.caloriesPerServing} cal
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {entries.length > 0 && (
        <ul className="food-log__entries">
          {entries.map((entry) => (
            <li key={entry.id} className="food-log-row">
              <span className="food-log-row__name">{entry.recipeName}</span>
              <label className="food-log-row__servings">
                <input
                  type="number"
                  min="0.25"
                  step="0.25"
                  defaultValue={entry.servings}
                  onBlur={(e) => void handleServingsChange(entry.id, e.target.value)}
                />
                serving{entry.servings === 1 ? "" : "s"}
              </label>
              <span className="muted food-log-row__macros">
                {round1(entry.proteinPerServing * entry.servings)}g protein · {round1(entry.caloriesPerServing * entry.servings)} cal
              </span>
              <button type="button" className="link-button" onClick={() => void handleRemove(entry.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
