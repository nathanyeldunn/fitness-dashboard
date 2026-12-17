import { useEffect, useState } from "react";
import { NicknameField } from "./NicknameField";
import type { CustomFoodRecord } from "../lib/db/schema";
import { createCustomFood, deleteCustomFood, getAllCustomFoods, updateCustomFood, type CustomFoodFields } from "../lib/db/customFoods";

const emptyForm = {
  name: "",
  basis: "perServing" as "per100g" | "perServing",
  protein: "",
  calories: "",
  carbs: "",
  fat: "",
  servingLabel: "",
  servingGrams: "",
};

type FormState = typeof emptyForm;

function parseFields(form: FormState): CustomFoodFields | null {
  const name = form.name.trim();
  const [protein, calories, carbs, fat] = [form.protein, form.calories, form.carbs, form.fat].map(parseFloat);
  if (!name || ![protein, calories, carbs, fat].every((n) => Number.isFinite(n) && n >= 0)) return null;
  const grams = form.servingGrams.trim() === "" ? null : parseFloat(form.servingGrams);
  if (grams !== null && !(Number.isFinite(grams) && grams > 0)) return null;
  return { name, basis: form.basis, protein, calories, carbs, fat, servingLabel: form.servingLabel.trim() || null, servingGrams: grams };
}

function toForm(f: CustomFoodRecord): FormState {
  return {
    name: f.name, basis: f.basis, protein: String(f.protein), calories: String(f.calories), carbs: String(f.carbs), fat: String(f.fat),
    servingLabel: f.servingLabel ?? "", servingGrams: f.servingGrams !== null ? String(f.servingGrams) : "",
  };
}

function describe(f: CustomFoodRecord): string {
  const per = f.basis === "per100g" ? "per 100 g" : `per ${f.servingLabel?.trim() || "serving"}`;
  const serving = f.servingGrams ? ` · 1 ${f.servingLabel?.trim() || "serving"} = ${f.servingGrams} g` : "";
  const mode = f.basis === "perServing" && !f.servingGrams ? " · logged by serving only" : "";
  return `${f.protein}g protein · ${f.calories} cal · ${f.carbs}g carbs · ${f.fat}g fat (${per})${serving}${mode}`;
}

export function CustomFoodManager() {
  const [foods, setFoods] = useState<CustomFoodRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [addForm, setAddForm] = useState<FormState>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormState>(emptyForm);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  async function refresh() {
    setFoods(await getAllCustomFoods());
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleAdd() {
    const fields = parseFields(addForm);
    if (!fields) return;
    await createCustomFood(fields);
    setAddForm(emptyForm);
    setShowAdd(false);
    await refresh();
  }

  async function handleSaveEdit() {
    const fields = parseFields(editForm);
    if (!fields || !editingId) return;
    await updateCustomFood(editingId, fields);
    setEditingId(null);
    await refresh();
  }

  async function handleDelete(id: string) {
    await deleteCustomFood(id);
    setConfirmDelete(null);
    await refresh();
  }

  return (
    <div className="recipe-manager">
      <div className="calendar-view__toolbar">
        <button type="button" className="btn-toggle" aria-pressed={showAdd} onClick={() => setShowAdd((v) => !v)}>
          Add food
        </button>
      </div>
      <p className="muted">
        Foods you enter from a label. "Describe meal" checks these before saved recipes and USDA, so your numbers always win.
      </p>

      {showAdd && <FoodForm form={addForm} onChange={setAddForm} onSubmit={() => void handleAdd()} submitLabel="Save food" />}

      {foods.length === 0 && !showAdd && <p className="muted">No custom foods yet — add one from its nutrition label.</p>}

      <ul className="recipe-manager__list">
        {foods.map((food) => (
          <li key={food.id} className="recipe-row">
            {editingId === food.id ? (
              <FoodForm form={editForm} onChange={setEditForm} onSubmit={() => void handleSaveEdit()} submitLabel="Save changes" />
            ) : (
              <>
                <div className="recipe-row__info">
                  <strong>{food.name}</strong>
                  <span className="muted">{describe(food)}</span>
                  <NicknameField table="customFoods" id={food.id} value={food.nicknames} />
                </div>
                <div className="recipe-row__actions">
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      setEditingId(food.id);
                      setEditForm(toForm(food));
                    }}
                  >
                    Edit
                  </button>
                  {confirmDelete === food.id ? (
                    <span className="scheduled-plan-row__confirm">
                      Delete permanently?
                      <button type="button" className="destructive" onClick={() => void handleDelete(food.id)}>
                        Confirm
                      </button>
                      <button type="button" className="link-button" onClick={() => setConfirmDelete(null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button type="button" className="link-button" onClick={() => setConfirmDelete(food.id)}>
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

interface FoodFormProps {
  form: FormState;
  onChange: (form: FormState) => void;
  onSubmit: () => void;
  submitLabel: string;
}

function FoodForm({ form, onChange, onSubmit, submitLabel }: FoodFormProps) {
  const valid = parseFields(form) !== null;
  const num = (key: "protein" | "calories" | "carbs" | "fat", label: string) => (
    <label className="calendar-view__field">
      {label}
      <input type="number" inputMode="decimal" min="0" step="any" value={form[key]} onChange={(e) => onChange({ ...form, [key]: e.target.value })} />
    </label>
  );
  return (
    <div className="recipe-form">
      <label className="calendar-view__field">
        Name
        <input value={form.name} onChange={(e) => onChange({ ...form, name: e.target.value })} placeholder="e.g. Vanilla whey protein" />
      </label>
      <label className="calendar-view__field">
        Label values are
        <select value={form.basis} onChange={(e) => onChange({ ...form, basis: e.target.value as FormState["basis"] })}>
          <option value="perServing">Per serving</option>
          <option value="per100g">Per 100 g</option>
        </select>
      </label>
      <div className="recipe-form__macros">
        {num("protein", "Protein (g)")}
        {num("calories", "Calories")}
        {num("carbs", "Carbs (g)")}
        {num("fat", "Fat (g)")}
      </div>
      <div className="recipe-form__macros">
        <label className="calendar-view__field">
          Serving label (optional)
          <input value={form.servingLabel} onChange={(e) => onChange({ ...form, servingLabel: e.target.value })} placeholder="e.g. 1 scoop" />
        </label>
        <label className="calendar-view__field">
          Serving weight, g (optional)
          <input
            type="number" inputMode="decimal" min="0" step="any" value={form.servingGrams}
            onChange={(e) => onChange({ ...form, servingGrams: e.target.value })}
          />
        </label>
      </div>
      <p className="muted">
        {form.basis === "perServing" && form.servingGrams.trim() === ""
          ? "With no serving weight this food is logged by serving only (no grams or ounces)."
          : "With a serving weight you can log it by serving or by weight."}
      </p>
      <button type="button" className="primary" onClick={onSubmit} disabled={!valid}>
        {submitLabel}
      </button>
    </div>
  );
}
