import { useEffect, useState } from "react";
import type { RecipeIngredientRecord } from "../lib/db/schema";
import {
  computeIngredientMacros,
  saveRecipeWithIngredients,
  sumIngredientMacros,
  type RecipeIngredientFields,
} from "../lib/db/nutrition";
import { FoodSearch } from "./FoodSearch";
import { AiFoodLog } from "./AiFoodLog";
import { getAllRecipes } from "../lib/db/nutrition";
import type { RecipeRecord } from "../lib/db/schema";
import { MicroAmountsEditor } from "./MicroAmountsEditor";
import type { MicroAmounts } from "../lib/micronutrients";

type WorkingIngredient = RecipeIngredientFields & { localId: string };

function makeLocalId(): string {
  return crypto.randomUUID();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function toWorkingIngredient(record: RecipeIngredientRecord): WorkingIngredient {
  return record.source === "usda"
    ? {
        localId: record.id,
        source: "usda",
        description: record.description,
        fdcId: record.fdcId,
        quantity: record.quantity,
        unitLabel: record.unitLabel,
        gramsPerUnit: record.gramsPerUnit,
        proteinPer100g: record.proteinPer100g,
        caloriesPer100g: record.caloriesPer100g,
        carbsPer100g: record.carbsPer100g,
        fatPer100g: record.fatPer100g,
      }
    : record.source === "recipe"
    ? {
        localId: record.id,
        source: "recipe",
        description: record.description,
        subRecipeId: record.subRecipeId,
        servings: record.servings,
        proteinPerServing: record.proteinPerServing,
        caloriesPerServing: record.caloriesPerServing,
        carbsPerServing: record.carbsPerServing,
        fatPerServing: record.fatPerServing,
        ...(record.micros ? { micros: record.micros } : {}),
      }
    : {
        localId: record.id,
        source: "manual",
        description: record.description,
        amountLabel: record.amountLabel,
        protein: record.protein,
        calories: record.calories,
        carbs: record.carbs,
        fat: record.fat,
        ...(record.micros ? { micros: record.micros } : {}),
      };
}

const emptyManualForm = { description: "", amountLabel: "", protein: "", calories: "", carbs: "", fat: "" };
type ManualForm = typeof emptyManualForm;

function parseManualForm(form: ManualForm, micros: MicroAmounts): WorkingIngredient | null {
  const description = form.description.trim();
  const amountLabel = form.amountLabel.trim();
  const protein = parseFloat(form.protein);
  const calories = parseFloat(form.calories);
  const carbs = parseFloat(form.carbs);
  const fat = parseFloat(form.fat);
  if (!description || !amountLabel) return null;
  if (![protein, calories, carbs, fat].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return {
    localId: makeLocalId(),
    source: "manual",
    description,
    amountLabel,
    protein,
    calories,
    carbs,
    fat,
    ...(Object.keys(micros).length > 0 ? { micros } : {}),
  };
}

interface Props {
  recipeId: string | null;
  initialName: string;
  initialServings: number;
  initialIngredients: RecipeIngredientRecord[];
  onSaved: () => void;
  onCancel: () => void;
}

export function RecipeBuilder({ recipeId, initialName, initialServings, initialIngredients, onSaved, onCancel }: Props) {
  const [name, setName] = useState(initialName);
  const [servingsInput, setServingsInput] = useState(String(initialServings));
  const [ingredients, setIngredients] = useState<WorkingIngredient[]>(initialIngredients.map(toWorkingIngredient));
  const [showSearch, setShowSearch] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualForm, setManualForm] = useState<ManualForm>(emptyManualForm);
  const [manualMicros, setManualMicros] = useState<MicroAmounts>({});
  const [showManualMicros, setShowManualMicros] = useState(false);
  const [manualMicrosKey, setManualMicrosKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [showPaste, setShowPaste] = useState(false);
  const [showRecipePicker, setShowRecipePicker] = useState(false);
  const [savedRecipes, setSavedRecipes] = useState<RecipeRecord[]>([]);
  const [pickedRecipeId, setPickedRecipeId] = useState("");
  const [pickedServings, setPickedServings] = useState("1");

  useEffect(() => {
    void getAllRecipes().then((all) => setSavedRecipes(all.filter((r) => r.id !== recipeId)));
  }, [recipeId]);

  function handleAddSubRecipe() {
    const r = savedRecipes.find((x) => x.id === pickedRecipeId);
    const servings = parseFloat(pickedServings);
    if (!r || !Number.isFinite(servings) || servings <= 0) return;
    setIngredients((prev) => [
      ...prev,
      {
        localId: makeLocalId(), source: "recipe", description: r.name, subRecipeId: r.id, servings,
        proteinPerServing: r.proteinPerServing, caloriesPerServing: r.caloriesPerServing,
        carbsPerServing: r.carbsPerServing, fatPerServing: r.fatPerServing,
        ...(r.micros ? { micros: r.micros.values } : {}),
      },
    ]);
    setPickedRecipeId("");
    setPickedServings("1");
    setShowRecipePicker(false);
  }

  function handleAddUsdaIngredient(
    description: string,
    _grams: number,
    _macros: { protein: number; calories: number; carbs: number; fat: number },
    source: { fdcId: string; quantity: number; unitLabel: string; gramsPerUnit: number; proteinPer100g: number; caloriesPer100g: number; carbsPer100g: number; fatPer100g: number },
  ) {
    setIngredients((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        source: "usda",
        description,
        fdcId: source.fdcId,
        quantity: source.quantity,
        unitLabel: source.unitLabel,
        gramsPerUnit: source.gramsPerUnit,
        proteinPer100g: source.proteinPer100g,
        caloriesPer100g: source.caloriesPer100g,
        carbsPer100g: source.carbsPer100g,
        fatPer100g: source.fatPer100g,
      },
    ]);
  }

  function handleAddManual() {
    const ing = parseManualForm(manualForm, manualMicros);
    if (!ing) return;
    setIngredients((prev) => [...prev, ing]);
    setManualForm(emptyManualForm);
    setManualMicros({});
    setShowManualMicros(false);
    setManualMicrosKey((k) => k + 1);
    setShowManualForm(false);
  }

  function handleRemoveIngredient(localId: string) {
    setIngredients((prev) => prev.filter((i) => i.localId !== localId));
  }

  function handleQuantityChange(localId: string, value: string) {
    const q = parseFloat(value);
    if (!Number.isFinite(q) || q <= 0) return;
    setIngredients((prev) =>
      prev.map((ing) => (ing.localId === localId
          ? ing.source === "usda" ? { ...ing, quantity: q } : ing.source === "recipe" ? { ...ing, servings: q } : ing
          : ing)),
    );
  }

  const totals = sumIngredientMacros(ingredients);
  const servingsNum = parseFloat(servingsInput);
  const validServings = Number.isFinite(servingsNum) && servingsNum > 0;
  const perServing = validServings
    ? {
        protein: round1(totals.protein / servingsNum),
        calories: round1(totals.calories / servingsNum),
        carbs: round1(totals.carbs / servingsNum),
        fat: round1(totals.fat / servingsNum),
      }
    : null;

  const canSave = name.trim().length > 0 && validServings && ingredients.length > 0 && !saving;

  async function handleSave() {
    if (!canSave) return;
    setSaving(true);
    try {
      const fields: RecipeIngredientFields[] = ingredients.map(({ localId: _localId, ...rest }) => rest);
      await saveRecipeWithIngredients(recipeId, name.trim(), servingsNum, fields);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="recipe-builder">
      <label className="calendar-view__field">
        Title
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chicken Rice Bowl" />
      </label>
      <label className="calendar-view__field">
        This batch makes how many servings?
        <input type="number" inputMode="decimal" min="1" step="any" value={servingsInput} onChange={(e) => setServingsInput(e.target.value)} />
      </label>

      {ingredients.length === 0 ? (
        <p className="muted">No ingredients yet — paste a list, search USDA, add a saved recipe, or add one manually below.</p>
      ) : (
        <ul className="ingredient-list">
          {ingredients.map((ing) => {
            const m = computeIngredientMacros(ing);
            return (
              <li key={ing.localId} className="ingredient-row">
                <div className="ingredient-row__info">
                  <strong>{ing.description}</strong>
                  {ing.source === "usda" || ing.source === "recipe" ? (
                    <span className="ingredient-row__amount">
                      <input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        defaultValue={ing.source === "usda" ? ing.quantity : ing.servings}
                        onBlur={(e) => handleQuantityChange(ing.localId, e.target.value)}
                      />
                      {ing.source === "usda" ? ing.unitLabel : `serving${ing.servings === 1 ? "" : "s"} · saved recipe`}
                    </span>
                  ) : (
                    <span className="muted"> · {ing.amountLabel}</span>
                  )}
                </div>
                <span className="muted ingredient-row__macros">
                  {m.protein}g protein · {m.calories} cal · {m.carbs}g carbs · {m.fat}g fat
                </span>
                <button type="button" className="link-button" onClick={() => handleRemoveIngredient(ing.localId)}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="calendar-view__toolbar">
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showSearch}
          onClick={() => setShowSearch((v) => !v)}
        >
          Search USDA
        </button>
        <button type="button" className="btn-toggle" aria-pressed={showPaste} onClick={() => setShowPaste((v) => !v)}>
          Paste ingredients
        </button>
        <button type="button" className="btn-toggle" aria-pressed={showRecipePicker} onClick={() => setShowRecipePicker((v) => !v)}>
          Add saved recipe
        </button>
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showManualForm}
          onClick={() => setShowManualForm((v) => !v)}
        >
          Add manually
        </button>
      </div>

      {showSearch && (
        <div className="calendar-view__panel">
          <FoodSearch confirmLabel="Add ingredient" onConfirm={handleAddUsdaIngredient} />
        </div>
      )}

      {showPaste && (
        <div className="calendar-view__panel">
          <p className="muted">
            Paste or type the ingredients with amounts. Each one is matched and shown for your review before it is added.
            Servings are never guessed — set them above.
          </p>
          <AiFoodLog
            allowWeb={false}
            confirmLabel="Add to recipe"
            placeholder="e.g. 2 cups cooked rice, 1 lb chicken breast raw, 1 tbsp olive oil"
            excludeRecipeId={recipeId}
            onLog={(entry) => setIngredients((prev) => [...prev, { ...entry.ingredient, localId: makeLocalId() }])}
            onDone={() => setShowPaste(false)}
          />
        </div>
      )}

      {showRecipePicker && (
        <div className="calendar-view__panel recipe-form">
          {savedRecipes.length === 0 ? (
            <p className="muted">No other saved recipes yet.</p>
          ) : (
            <>
              <label className="calendar-view__field">
                Recipe
                <select value={pickedRecipeId} onChange={(e) => setPickedRecipeId(e.target.value)}>
                  <option value="" disabled>Select a recipe…</option>
                  {savedRecipes.map((r) => (
                    <option key={r.id} value={r.id}>{r.name}</option>
                  ))}
                </select>
              </label>
              <label className="calendar-view__field">
                Servings of it in this batch
                <input type="number" inputMode="decimal" min="0" step="any" value={pickedServings} onChange={(e) => setPickedServings(e.target.value)} />
              </label>
              <p className="muted">Uses that recipe's per-serving values as they are now; re-save this recipe to pick up later edits.</p>
              <button type="button" className="primary" onClick={handleAddSubRecipe} disabled={!pickedRecipeId}>
                Add ingredient
              </button>
            </>
          )}
        </div>
      )}

      {showManualForm && (
        <div className="calendar-view__panel recipe-form">
          <label className="calendar-view__field">
            Ingredient name
            <input
              value={manualForm.description}
              onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
              placeholder="e.g. Levels Chocolate Whey Protein Powder"
            />
          </label>
          <label className="calendar-view__field">
            Amount
            <input
              value={manualForm.amountLabel}
              onChange={(e) => setManualForm({ ...manualForm, amountLabel: e.target.value })}
              placeholder="e.g. 1 scoop"
            />
          </label>
          <div className="recipe-form__macros">
            <label className="calendar-view__field">
              Protein (g)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={manualForm.protein}
                onChange={(e) => setManualForm({ ...manualForm, protein: e.target.value })}
              />
            </label>
            <label className="calendar-view__field">
              Calories
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={manualForm.calories}
                onChange={(e) => setManualForm({ ...manualForm, calories: e.target.value })}
              />
            </label>
            <label className="calendar-view__field">
              Carbs (g)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={manualForm.carbs}
                onChange={(e) => setManualForm({ ...manualForm, carbs: e.target.value })}
              />
            </label>
            <label className="calendar-view__field">
              Fat (g)
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={manualForm.fat}
                onChange={(e) => setManualForm({ ...manualForm, fat: e.target.value })}
              />
            </label>
          </div>
          <p className="muted">Macros are for the amount above, not per 100g.</p>
          <button type="button" className="link-button" onClick={() => setShowManualMicros((v) => !v)}>
            {showManualMicros ? "Hide micronutrients" : "+ Micronutrients (optional)"}
          </button>
          {showManualMicros && <MicroAmountsEditor key={manualMicrosKey} value={manualMicros} onChange={setManualMicros} />}
          <button type="button" className="primary" onClick={handleAddManual} disabled={!parseManualForm(manualForm, manualMicros)}>
            Add ingredient
          </button>
        </div>
      )}

      {ingredients.length > 0 && (
        <div className="daily-totals">
          <p className="muted">
            Batch total: {round1(totals.protein)}g protein · {round1(totals.calories)} cal · {round1(totals.carbs)}g
            carbs · {round1(totals.fat)}g fat
          </p>
          {perServing ? (
            <p>
              <strong>Per serving:</strong> {perServing.protein}g protein · {perServing.calories} cal ·{" "}
              {perServing.carbs}g carbs · {perServing.fat}g fat
            </p>
          ) : (
            <p className="muted">Enter a valid servings count to see per-serving macros.</p>
          )}
        </div>
      )}

      <div className="food-search__actions">
        <button type="button" className="primary" onClick={() => void handleSave()} disabled={!canSave}>
          {saving ? "Saving…" : "Save recipe"}
        </button>
        <button type="button" className="link-button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
