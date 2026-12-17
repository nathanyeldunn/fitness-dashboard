import { NicknameField } from "./NicknameField";
import { useEffect, useState } from "react";
import type { RecipeIngredientRecord, RecipeRecord } from "../lib/db/schema";
import {
  createRecipe,
  deleteRecipe,
  getAllRecipes,
  getIngredientsForRecipe,
  type RecipeFields,
  updateRecipe,
} from "../lib/db/nutrition";
import { FoodSearch } from "./FoodSearch";
import { MicroAmountsEditor } from "./MicroAmountsEditor";
import { MICRO_DEFS, type MicroAmounts } from "../lib/micronutrients";
import {
  backfillRecipeMicros,
  countRecalculableRecipeLogs,
  recalculatePastRecipeLogs,
  recipeMicrosToAmounts,
} from "../lib/db/recipeMicros";
import { getAppSecret } from "../lib/aiApi";
import type { FoodLogMicrosRecord } from "../lib/db/schema";
import { RecipeBuilder } from "./RecipeBuilder";

const emptyForm = {
  name: "",
  proteinPerServing: "",
  caloriesPerServing: "",
  carbsPerServing: "",
  fatPerServing: "",
  micros: {} as MicroAmounts,
};

type FormState = typeof emptyForm;

function parseFields(form: FormState): RecipeFields | null {
  const name = form.name.trim();
  const protein = parseFloat(form.proteinPerServing);
  const calories = parseFloat(form.caloriesPerServing);
  const carbs = parseFloat(form.carbsPerServing);
  const fat = parseFloat(form.fatPerServing);
  if (!name) return null;
  if (![protein, calories, carbs, fat].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return { name, proteinPerServing: protein, caloriesPerServing: calories, carbsPerServing: carbs, fatPerServing: fat, micros: form.micros };
}

interface BuilderState {
  recipeId: string | null;
  name: string;
  servings: number;
  ingredients: RecipeIngredientRecord[];
}

export function RecipeManager() {
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [showQuickLookup, setShowQuickLookup] = useState(false);
  const [addForm, setAddForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormState>(emptyForm);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [builder, setBuilder] = useState<BuilderState | null>(null);
  const [addFormKey, setAddFormKey] = useState(0);
  const [recalculableCount, setRecalculableCount] = useState(0);
  const [backfilling, setBackfilling] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [microStatus, setMicroStatus] = useState<string | null>(null);

  async function refresh() {
    setRecipes(await getAllRecipes());
    setRecalculableCount(await countRecalculableRecipeLogs());
  }

  async function handleBackfill() {
    if (!getAppSecret()) {
      setMicroStatus("Enter your app secret first (in Quick lookup) — it's needed to fetch ingredient nutrient data.");
      return;
    }
    setBackfilling(true);
    setMicroStatus(null);
    try {
      const r = await backfillRecipeMicros();
      setMicroStatus(
        `Updated ${r.recipesUpdated} recipe${r.recipesUpdated === 1 ? "" : "s"} · fetched ${r.foodsFetched} USDA food${r.foodsFetched === 1 ? "" : "s"}` +
          (r.foodsFailed > 0 ? ` · ${r.foodsFailed} couldn't be fetched (counted as no data)` : ""),
      );
      await refresh();
    } catch (e) {
      setMicroStatus(e instanceof Error ? e.message : "Couldn't update recipes.");
    } finally {
      setBackfilling(false);
    }
  }

  async function handleRecalculatePast() {
    setRecalculating(true);
    try {
      const n = await recalculatePastRecipeLogs();
      setMicroStatus(`Updated micronutrients on ${n} past log ${n === 1 ? "entry" : "entries"}. Their macros were not changed.`);
      await refresh();
    } finally {
      setRecalculating(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleAdd() {
    const fields = parseFields(addForm);
    if (!fields) return;
    await createRecipe(fields);
    setAddForm(emptyForm);
    setAddFormKey((k) => k + 1);
    setShowAdd(false);
    await refresh();
  }

  function handleQuickLookupConfirm(
    description: string,
    _grams: number,
    macros: { protein: number; calories: number; carbs: number; fat: number },
    _source: unknown,
    micros: FoodLogMicrosRecord | null,
  ) {
    const prefilled: MicroAmounts = {};
    if (micros && !micros.incomplete) {
      for (const def of MICRO_DEFS) {
        const v = micros.values[def.key];
        if (v !== null && def.key !== "folateTotal") prefilled[def.key] = v;
      }
    }
    setAddFormKey((k) => k + 1);
    setAddForm({
      name: description,
      proteinPerServing: String(macros.protein),
      caloriesPerServing: String(macros.calories),
      carbsPerServing: String(macros.carbs),
      fatPerServing: String(macros.fat),
      micros: prefilled,
    });
    setShowQuickLookup(false);
    setShowAdd(true);
  }

  async function startEdit(recipe: RecipeRecord) {
    const ingredients = await getIngredientsForRecipe(recipe.id);
    if (ingredients.length > 0) {
      setBuilder({ recipeId: recipe.id, name: recipe.name, servings: recipe.servings ?? 1, ingredients });
      return;
    }
    setEditingId(recipe.id);
    setEditForm({
      name: recipe.name,
      proteinPerServing: String(recipe.proteinPerServing),
      caloriesPerServing: String(recipe.caloriesPerServing),
      carbsPerServing: String(recipe.carbsPerServing),
      fatPerServing: String(recipe.fatPerServing),
      micros: recipeMicrosToAmounts(recipe.micros),
    });
  }

  async function handleSaveEdit() {
    const fields = parseFields(editForm);
    if (!fields || !editingId) return;
    await updateRecipe(editingId, fields);
    setEditingId(null);
    await refresh();
  }

  async function handleDelete(recipeId: string) {
    await deleteRecipe(recipeId);
    setConfirmDelete(null);
    await refresh();
  }

  if (builder) {
    return (
      <div className="recipe-manager">
        <RecipeBuilder
          recipeId={builder.recipeId}
          initialName={builder.name}
          initialServings={builder.servings}
          initialIngredients={builder.ingredients}
          onSaved={() => {
            setBuilder(null);
            void refresh();
          }}
          onCancel={() => setBuilder(null)}
        />
      </div>
    );
  }

  return (
    <div className="recipe-manager">
      <div className="calendar-view__toolbar">
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showAdd}
          onClick={() => {
            setShowQuickLookup(false);
            setShowAdd((v) => !v);
          }}
        >
          Quick recipe
        </button>
        <button
          type="button"
          className="btn-toggle"
          onClick={() => setBuilder({ recipeId: null, name: "", servings: 1, ingredients: [] })}
        >
          Build recipe
        </button>
        <button
          type="button"
          className="btn-toggle"
          aria-pressed={showQuickLookup}
          onClick={() => {
            setShowAdd(false);
            setShowQuickLookup((v) => !v);
          }}
        >
          Quick lookup
        </button>
      </div>

      {showQuickLookup && (
        <div className="calendar-view__panel">
          <p className="muted">Search and confirm a food, then review and save it as a recipe below.</p>
          <FoodSearch confirmLabel="Use for new recipe" onConfirm={handleQuickLookupConfirm} />
        </div>
      )}

      {showAdd && (
        <RecipeForm
          key={addFormKey}
          form={addForm}
          onChange={setAddForm}
          onSubmit={() => void handleAdd()}
          submitLabel="Save recipe"
        />
      )}

      {recipes.length === 0 && !showAdd && (
        <p className="muted">No recipes yet — add one with its per-serving macros to start logging food.</p>
      )}

      {recipes.length > 0 && (
        <div className="recipe-manager__micro-tools">
          <button type="button" onClick={() => void handleBackfill()} disabled={backfilling}>
            {backfilling ? "Updating recipes…" : "Add micronutrients to my recipes"}
          </button>
          {recalculableCount > 0 && (
            <button type="button" onClick={() => void handleRecalculatePast()} disabled={recalculating}>
              {recalculating ? "Updating…" : `Update ${recalculableCount} past log ${recalculableCount === 1 ? "entry" : "entries"} from recipes`}
            </button>
          )}
          {microStatus && <p className="muted">{microStatus}</p>}
        </div>
      )}

      <ul className="recipe-manager__list">
        {recipes.map((recipe) => (
          <li key={recipe.id} className="recipe-row">
            {editingId === recipe.id ? (
              <RecipeForm form={editForm} onChange={setEditForm} onSubmit={() => void handleSaveEdit()} submitLabel="Save changes" />
            ) : (
              <>
                <div className="recipe-row__info">
                  <strong>{recipe.name}</strong>
                  <span className="muted">
                    {recipe.proteinPerServing}g protein · {recipe.caloriesPerServing} cal · {recipe.carbsPerServing}g
                    carbs · {recipe.fatPerServing}g fat (per serving)
                  </span>
                  <NicknameField table="recipes" id={recipe.id} value={recipe.nicknames} />
                  <span className="muted">
                    {recipe.micros
                      ? `Micronutrients: data for ${recipe.micros.ingredientsWithData} of ${recipe.micros.ingredientCount} ${recipe.micros.ingredientCount === 1 ? "entry" : "ingredients"}`
                      : "No micronutrient data"}
                  </span>
                </div>
                <div className="recipe-row__actions">
                  <button type="button" className="link-button" onClick={() => void startEdit(recipe)}>
                    Edit
                  </button>
                  {confirmDelete === recipe.id ? (
                    <span className="scheduled-plan-row__confirm">
                      Delete permanently?
                      <button type="button" className="destructive" onClick={() => void handleDelete(recipe.id)}>
                        Confirm
                      </button>
                      <button type="button" className="link-button" onClick={() => setConfirmDelete(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="link-button" onClick={() => setConfirmDelete(recipe.id)}>
                      Delete
                    </button>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface RecipeFormProps {
  form: FormState;
  onChange: (form: FormState) => void;
  onSubmit: () => void;
  submitLabel: string;
}

function RecipeForm({ form, onChange, onSubmit, submitLabel }: RecipeFormProps) {
  const valid = parseFields(form) !== null;
  const [showMicros, setShowMicros] = useState(Object.keys(form.micros).length > 0);
  return (
    <div className="recipe-form">
      <label className="calendar-view__field">
        Title
        <input value={form.name} onChange={(e) => onChange({ ...form, name: e.target.value })} placeholder="e.g. Chicken Rice Bowl" />
      </label>
      <div className="recipe-form__macros">
        <label className="calendar-view__field">
          Protein (g)
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={form.proteinPerServing}
            onChange={(e) => onChange({ ...form, proteinPerServing: e.target.value })}
          />
        </label>
        <label className="calendar-view__field">
          Calories
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={form.caloriesPerServing}
            onChange={(e) => onChange({ ...form, caloriesPerServing: e.target.value })}
          />
        </label>
        <label className="calendar-view__field">
          Carbs (g)
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={form.carbsPerServing}
            onChange={(e) => onChange({ ...form, carbsPerServing: e.target.value })}
          />
        </label>
        <label className="calendar-view__field">
          Fat (g)
          <input
            type="number"
            inputMode="decimal"
            min="0"
            value={form.fatPerServing}
            onChange={(e) => onChange({ ...form, fatPerServing: e.target.value })}
          />
        </label>
      </div>
      <p className="muted">All values are per serving.</p>
      <button type="button" className="link-button" onClick={() => setShowMicros((v) => !v)}>
        {showMicros ? "Hide micronutrients" : "+ Micronutrients per serving (optional)"}
      </button>
      {showMicros && <MicroAmountsEditor value={form.micros} onChange={(micros) => onChange({ ...form, micros })} />}
      <button type="button" className="primary" onClick={onSubmit} disabled={!valid}>
        {submitLabel}
      </button>
    </div>
  );
}
