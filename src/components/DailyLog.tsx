import { useEffect, useRef, useState } from "react";
import type { FoodLogEntryRecord, FoodLogMicrosRecord, MealType, RecipeRecord, SupplementLogEntryRecord, SupplementRecord } from "../lib/db/schema";
import {
  computeDailyTotals,
  deleteLogEntry,
  getAllRecipes,
  getLogEntriesForDate,
  logFood,
  logQuickFood,
  updateLogEntryServings,
} from "../lib/db/nutrition";
import { deleteWaterEntry, getWaterEntry, logWater } from "../lib/db/water";
import { addAndLogSupplement, deleteSupplementLogEntry, getSupplementLogEntriesForDate, getSupplements, logSupplement } from "../lib/db/supplements";
import { AiFoodLog, type AiLogEntry } from "./AiFoodLog";
import { FoodSearch } from "./FoodSearch";
import { MicroAmountsEditor } from "./MicroAmountsEditor";
import { SupplementManager } from "./SupplementManager";
import type { MicroAmounts } from "../lib/micronutrients";
import { IconCapsule, IconChevronDown, IconDroplet, IconLeaf, IconMoon, IconSun, IconSunrise } from "./icons";

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const MEAL_TYPES: { type: MealType; label: string; icon: (props: { width: number; height: number }) => React.JSX.Element }[] = [
  { type: "breakfast", label: "Breakfast", icon: IconSunrise },
  { type: "lunch", label: "Lunch", icon: IconSun },
  { type: "dinner", label: "Dinner", icon: IconMoon },
  { type: "snack", label: "Snacks", icon: IconLeaf },
];

const WATER_PRESETS_OZ = [8, 16, 32];

interface AccordionHeaderProps {
  Icon: (props: { width: number; height: number }) => React.JSX.Element;
  label: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
}

function AccordionHeader({ Icon, label, summary, open, onToggle }: AccordionHeaderProps) {
  return (
    <button type="button" className="log-row-card__header log-row-card__header--button" aria-expanded={open} onClick={onToggle}>
      <span className="log-row-card__icon">
        <Icon width={18} height={18} />
      </span>
      <span className="log-row-card__label">{label}</span>
      <span className="log-row-card__summary">{summary}</span>
      <span className={open ? "log-row-card__chevron log-row-card__chevron--open" : "log-row-card__chevron"}>
        <IconChevronDown width={16} height={16} />
      </span>
    </button>
  );
}

function formatMacroSummary(totals: { protein: number; calories: number; carbs: number; fat: number }): string {
  return `${round1(totals.calories)} cal · ${round1(totals.protein)}P · ${round1(totals.carbs)}C · ${round1(totals.fat)}F`;
}

interface Props {
  date: string;
  /** Notified after every successful load/mutation, so a parent showing its own summary of this same date (e.g. NutritionSummary) can refetch and stay in sync. */
  onChanged?: () => void;
}

export function DailyLog({ date, onChanged }: Props) {
  const dateRef = useRef(date);
  useEffect(() => {
    dateRef.current = date;
  }, [date]);

  const [entries, setEntries] = useState<FoodLogEntryRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [waterOz, setWaterOz] = useState(0);
  const [supplementEntries, setSupplementEntries] = useState<SupplementLogEntryRecord[]>([]);
  const [savedSupplements, setSavedSupplements] = useState<SupplementRecord[]>([]);
  // Accordion: at most one meal/water row is expanded at a time; null = all collapsed.
  const [openRow, setOpenRow] = useState<MealType | "water" | null>(null);

  function toggleRow(row: MealType | "water") {
    setOpenRow((current) => (current === row ? null : row));
  }

  async function refresh() {
    const d = dateRef.current;
    const [e, r, water, supEntries, supList] = await Promise.all([
      getLogEntriesForDate(d),
      getAllRecipes(),
      getWaterEntry(d),
      getSupplementLogEntriesForDate(d),
      getSupplements(),
    ]);
    if (dateRef.current !== d) return;
    setEntries(e);
    setRecipes(r);
    setWaterOz(water?.ounces ?? 0);
    setSupplementEntries(supEntries);
    setSavedSupplements(supList);
    onChanged?.();
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  async function handleLogRecipe(mealType: MealType, recipe: RecipeRecord) {
    await logFood(recipe, date, 1, mealType);
    await refresh();
  }

  async function handleLogQuick(
    mealType: MealType,
    description: string,
    macros: { protein: number; calories: number; carbs: number; fat: number },
    micros: FoodLogMicrosRecord | null,
    recipeId: string | null = null,
    servings = 1,
  ) {
    await logQuickFood(description, macros, date, mealType, micros ?? undefined, recipeId, servings);
    await refresh();
  }

  async function handleServingsChange(entryId: string, value: string) {
    const servings = parseFloat(value);
    if (!Number.isFinite(servings) || servings <= 0) return;
    await updateLogEntryServings(entryId, servings);
    await refresh();
  }

  async function handleRemoveEntry(entryId: string) {
    await deleteLogEntry(entryId);
    await refresh();
  }

  async function handleAddWater(amount: number) {
    await logWater(date, waterOz + amount);
    await refresh();
  }

  async function handleClearWater() {
    await deleteWaterEntry(date);
    await refresh();
  }

  async function handleLogSavedSupplement(supplement: SupplementRecord) {
    await logSupplement(supplement, date);
    await refresh();
  }

  async function handleAddNewSupplement(name: string, doseLabel: string, micros: MicroAmounts) {
    await addAndLogSupplement(name, doseLabel, date, micros);
    await refresh();
  }

  async function handleRemoveSupplementEntry(entryId: string) {
    await deleteSupplementLogEntry(entryId);
    await refresh();
  }

  const otherEntries = entries.filter((e) => e.mealType === "other");

  return (
    <div className="daily-log">
      <SupplementRow
        entries={supplementEntries}
        saved={savedSupplements}
        onLogSaved={(s) => void handleLogSavedSupplement(s)}
        onAddNew={(name, dose, micros) => void handleAddNewSupplement(name, dose, micros)}
        onSavedChanged={() => void refresh()}
        onRemove={(id) => void handleRemoveSupplementEntry(id)}
      />

      {MEAL_TYPES.map(({ type, label, icon }) => (
        <MealTypeRow
          key={type}
          label={label}
          Icon={icon}
          entries={entries.filter((e) => e.mealType === type)}
          recipes={recipes}
          open={openRow === type}
          onToggle={() => toggleRow(type)}
          onLogRecipe={(recipe) => void handleLogRecipe(type, recipe)}
          onLogQuick={(description, macros, micros) => void handleLogQuick(type, description, macros, micros)}
          onLogAi={(e) => handleLogQuick(type, e.description, e.macros, e.micros, e.recipeId, e.servings)}
          onServingsChange={(id, value) => void handleServingsChange(id, value)}
          onRemove={(id) => void handleRemoveEntry(id)}
        />
      ))}

      <WaterRow
        ounces={waterOz}
        open={openRow === "water"}
        onToggle={() => toggleRow("water")}
        onAdd={(amount) => void handleAddWater(amount)} onClear={() => void handleClearWater()}
      />

      {otherEntries.length > 0 && (
        <div className="log-row-card">
          <div className="log-row-card__header">
            <span className="log-row-card__label">Other</span>
            <span className="muted">logged before meal tracking</span>
          </div>
          <ul className="food-log__entries">
            {otherEntries.map((entry) => (
              <FoodEntryRow
                key={entry.id}
                entry={entry}
                onServingsChange={(value) => void handleServingsChange(entry.id, value)}
                onRemove={() => void handleRemoveEntry(entry.id)}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface FoodEntryRowProps {
  entry: FoodLogEntryRecord;
  onServingsChange: (value: string) => void;
  onRemove: () => void;
}

function FoodEntryRow({ entry, onServingsChange, onRemove }: FoodEntryRowProps) {
  return (
    <li className="food-log-row">
      <span className="food-log-row__name">{entry.recipeName}</span>
      <label className="food-log-row__servings">
        <input type="number" inputMode="decimal" min="0.25" step="0.25" defaultValue={entry.servings} onBlur={(e) => onServingsChange(e.target.value)} />
        serving{entry.servings === 1 ? "" : "s"}
      </label>
      <span className="muted food-log-row__macros">
        {round1(entry.proteinPerServing * entry.servings)}g protein · {round1(entry.caloriesPerServing * entry.servings)} cal
      </span>
      <button type="button" className="link-button" onClick={onRemove}>
        Remove
      </button>
    </li>
  );
}

interface MealTypeRowProps {
  label: string;
  Icon: (props: { width: number; height: number }) => React.JSX.Element;
  entries: FoodLogEntryRecord[];
  recipes: RecipeRecord[];
  open: boolean;
  onToggle: () => void;
  onLogRecipe: (recipe: RecipeRecord) => void;
  onLogQuick: (
    description: string,
    macros: { protein: number; calories: number; carbs: number; fat: number },
    micros: FoodLogMicrosRecord | null,
  ) => void | Promise<void>;
  onLogAi: (entry: AiLogEntry) => void | Promise<void>;
  onServingsChange: (entryId: string, value: string) => void;
  onRemove: (entryId: string) => void;
}

function MealTypeRow({ label, Icon, entries, recipes, open, onToggle, onLogRecipe, onLogQuick, onLogAi, onServingsChange, onRemove }: MealTypeRowProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [showQuickLookup, setShowQuickLookup] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const totals = computeDailyTotals(entries);

  return (
    <div className="log-row-card">
      <AccordionHeader
        Icon={Icon}
        label={label}
        summary={entries.length > 0 ? formatMacroSummary(totals) : "Not logged yet"}
        open={open}
        onToggle={onToggle}
      />

      {open && (
        <>
      {entries.length > 0 && (
        <ul className="food-log__entries">
          {entries.map((entry) => (
            <FoodEntryRow
              key={entry.id}
              entry={entry}
              onServingsChange={(value) => onServingsChange(entry.id, value)}
              onRemove={() => onRemove(entry.id)}
            />
          ))}
        </ul>
      )}

      <div className="calendar-view__toolbar">
        <button
          type="button"
          className="btn-toggle btn-toggle--sm"
          aria-pressed={showPicker}
          onClick={() => {
            setShowPicker((v) => !v);
            setShowQuickLookup(false);
            setShowAi(false);
          }}
        >
          Log recipe
        </button>
        <button
          type="button"
          className="btn-toggle btn-toggle--sm"
          aria-pressed={showQuickLookup}
          onClick={() => {
            setShowQuickLookup((v) => !v);
            setShowPicker(false);
            setShowAi(false);
          }}
        >
          Quick lookup
        </button>
        <button
          type="button"
          className="btn-toggle btn-toggle--sm"
          aria-pressed={showAi}
          onClick={() => {
            setShowAi((v) => !v);
            setShowPicker(false);
            setShowQuickLookup(false);
          }}
        >
          Describe meal
        </button>
      </div>

      {showQuickLookup && (
        <div className="calendar-view__panel">
          <FoodSearch
            confirmLabel={`Log to ${label}`}
            onConfirm={(description, _grams, macros, _source, micros) => {
              onLogQuick(description, macros, micros);
              setShowQuickLookup(false);
            }}
          />
        </div>
      )}

      {showAi && (
        <div className="calendar-view__panel">
          <AiFoodLog confirmLabel={`Log to ${label}`} onLog={onLogAi} onDone={() => setShowAi(false)} />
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
                  <button
                    type="button"
                    className="picker__item"
                    onClick={() => {
                      onLogRecipe(r);
                      setShowPicker(false);
                    }}
                  >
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
        </>
      )}
    </div>
  );
}

interface SupplementRowProps {
  entries: SupplementLogEntryRecord[];
  saved: SupplementRecord[];
  onLogSaved: (supplement: SupplementRecord) => void;
  onAddNew: (name: string, doseLabel: string, micros: MicroAmounts) => void;
  onSavedChanged: () => void;
  onRemove: (entryId: string) => void;
}

function SupplementRow({ entries, saved, onLogSaved, onAddNew, onSavedChanged, onRemove }: SupplementRowProps) {
  const [showPicker, setShowPicker] = useState(false);
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDose, setNewDose] = useState("");
  const [newMicros, setNewMicros] = useState<MicroAmounts>({});
  const [showNewMicros, setShowNewMicros] = useState(false);
  const [showManage, setShowManage] = useState(false);

  function submitNew() {
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddNew(trimmed, newDose.trim(), newMicros);
    setNewName("");
    setNewDose("");
    setNewMicros({});
    setShowNewMicros(false);
    setShowNewForm(false);
    setShowPicker(false);
  }

  return (
    <div className="log-row-card">
      <div className="log-row-card__header">
        <span className="log-row-card__icon">
          <IconCapsule width={18} height={18} />
        </span>
        <span className="log-row-card__label">Supplements</span>
        <span className="log-row-card__summary">{entries.length > 0 ? `${entries.length} logged` : "Not logged yet"}</span>
      </div>

      {entries.length > 0 && (
        <ul className="food-log__entries">
          {entries.map((entry) => (
            <li key={entry.id} className="food-log-row">
              <span className="food-log-row__name">{entry.name}</span>
              {entry.doseLabel && <span className="muted food-log-row__macros">{entry.doseLabel}</span>}
              <button type="button" className="link-button" onClick={() => onRemove(entry.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="calendar-view__toolbar">
        <button
          type="button"
          className="btn-toggle btn-toggle--sm"
          aria-pressed={showPicker}
          onClick={() => setShowPicker((v) => !v)}
        >
          Add supplement
        </button>
        <button type="button" className="btn-toggle btn-toggle--sm" aria-pressed={showManage} onClick={() => setShowManage((v) => !v)}>
          Manage
        </button>
      </div>

      {showManage && (
        <div className="calendar-view__panel">
          <SupplementManager onChanged={onSavedChanged} />
        </div>
      )}

      {showPicker && (
        <div className="calendar-view__panel">
          {saved.length > 0 && (
            <ul className="picker__list">
              {saved.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="picker__item"
                    onClick={() => {
                      onLogSaved(s);
                      setShowPicker(false);
                    }}
                  >
                    {s.name}
                    {s.doseLabel && <span className="muted"> · {s.doseLabel}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {showNewForm ? (
            <div className="recipe-form">
              <label className="calendar-view__field">
                Name
                <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Creatine" />
              </label>
              <label className="calendar-view__field">
                Dose (optional)
                <input value={newDose} onChange={(e) => setNewDose(e.target.value)} placeholder="e.g. 5g" />
              </label>
              <button type="button" className="link-button" onClick={() => setShowNewMicros((v) => !v)}>
                {showNewMicros ? "Hide nutrients" : "+ Nutrients in one dose (optional)"}
              </button>
              {showNewMicros && <MicroAmountsEditor value={newMicros} onChange={setNewMicros} />}
              <button type="button" className="primary" onClick={submitNew} disabled={!newName.trim()}>
                Save &amp; log
              </button>
            </div>
          ) : (
            <button type="button" className="link-button" onClick={() => setShowNewForm(true)}>
              + New supplement
            </button>
          )}
        </div>
      )}
    </div>
  );
}

interface WaterRowProps {
  ounces: number;
  open: boolean;
  onToggle: () => void;
  onAdd: (amount: number) => void;
  onClear: () => void;
}

function WaterRow({ ounces, open, onToggle, onAdd, onClear }: WaterRowProps) {
  const [customInput, setCustomInput] = useState("");

  function submitCustom() {
    const amount = parseFloat(customInput);
    if (!Number.isFinite(amount) || amount <= 0) return;
    onAdd(amount);
    setCustomInput("");
  }

  return (
    <div className="log-row-card">
      <AccordionHeader
        Icon={IconDroplet}
        label="Water"
        summary={ounces > 0 ? `${round1(ounces)} oz today` : "Not logged yet"}
        open={open}
        onToggle={onToggle}
      />

      {open && (
      <div className="water-row__presets">
        {WATER_PRESETS_OZ.map((amount) => (
          <button type="button" key={amount} className="btn-toggle btn-toggle--sm" onClick={() => onAdd(amount)}>
            +{amount} oz
          </button>
        ))}
        <input
          type="number"
          inputMode="numeric"
          min="0"
          step="1"
          value={customInput}
          onChange={(e) => setCustomInput(e.target.value)}
          placeholder="oz"
          className="water-row__custom-input"
        />
        <button type="button" className="btn-toggle btn-toggle--sm" onClick={submitCustom} disabled={!customInput.trim()}>
          Add
        </button>
        {ounces > 0 && (
          <button type="button" className="link-button water-row__clear" onClick={onClear}>
            Clear
          </button>
        )}
      </div>
      )}
    </div>
  );
}
