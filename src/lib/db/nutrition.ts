import { db } from "./database";
import type { MicroAmounts, MicroValues } from "../micronutrients";
import { computeRecipeMicros, recipeMicrosFromAmounts, recipeMicrosToLogMicros } from "./recipeMicros";
import type { FoodLogEntryRecord, FoodLogMicrosRecord, MealType, RecipeIngredientRecord, RecipeRecord } from "./schema";

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export interface RecipeFields {
  name: string;
  proteinPerServing: number;
  caloriesPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  /** Optional per-serving micronutrients for a flat (no ingredients) recipe, in DRI units. */
  micros?: MicroAmounts;
}

export async function getAllRecipes(): Promise<RecipeRecord[]> {
  return db.recipes.orderBy("name").toArray();
}

export async function createRecipe(fields: RecipeFields): Promise<string> {
  const id = makeId("recipe");
  const { micros, ...rest } = fields;
  const recipeMicros = recipeMicrosFromAmounts(micros);
  await db.recipes.add({
    id,
    ...rest,
    servings: null,
    createdAt: new Date().toISOString(),
    ...(recipeMicros ? { micros: recipeMicros } : {}),
  });
  return id;
}

export async function updateRecipe(recipeId: string, fields: RecipeFields): Promise<void> {
  const { micros, ...rest } = fields;
  // Explicit undefined makes Dexie drop the property, so clearing every nutrient really clears it.
  await db.recipes.update(recipeId, { ...rest, micros: recipeMicrosFromAmounts(micros) });
}

/** Removes the recipe from future logging only — entries already logged from it keep their own snapshotted macros. */
export async function deleteRecipe(recipeId: string): Promise<void> {
  await db.transaction("rw", [db.recipes, db.recipeIngredients], async () => {
    await db.recipes.delete(recipeId);
    await db.recipeIngredients.where("recipeId").equals(recipeId).delete();
  });
}

export type RecipeIngredientFields =
  | {
      source: "usda";
      description: string;
      fdcId: string;
      quantity: number;
      unitLabel: string;
      gramsPerUnit: number;
      proteinPer100g: number;
      caloriesPer100g: number;
      carbsPer100g: number;
      fatPer100g: number;
    }
  | {
      source: "manual";
      description: string;
      amountLabel: string;
      protein: number;
      calories: number;
      carbs: number;
      fat: number;
      /** Optional label values for the whole stated amount, in DRI units. */
      micros?: MicroAmounts;
    }
  | SubRecipeIngredientFields;

export type SubRecipeIngredientFields = {
  source: "recipe";
  description: string;
  subRecipeId: string;
  servings: number;
  proteinPerServing: number;
  caloriesPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  micros?: MicroValues;
};

export interface IngredientMacros {
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
}

/** Computes one ingredient's absolute macros — for a manual ingredient these are already absolute; for a USDA ingredient they're derived from quantity * gramsPerUnit scaled against the per-100g figures. */
export function computeIngredientMacros(ingredient: RecipeIngredientFields | RecipeIngredientRecord): IngredientMacros {
  if (ingredient.source === "recipe") {
    const n = ingredient.servings;
    return {
      protein: round1(ingredient.proteinPerServing * n),
      calories: round1(ingredient.caloriesPerServing * n),
      carbs: round1(ingredient.carbsPerServing * n),
      fat: round1(ingredient.fatPerServing * n),
    };
  }
  if (ingredient.source === "manual") {
    return {
      protein: ingredient.protein,
      calories: ingredient.calories,
      carbs: ingredient.carbs,
      fat: ingredient.fat,
    };
  }
  const grams = ingredient.quantity * ingredient.gramsPerUnit;
  const factor = grams / 100;
  return {
    protein: round1(ingredient.proteinPer100g * factor),
    calories: round1(ingredient.caloriesPer100g * factor),
    carbs: round1(ingredient.carbsPer100g * factor),
    fat: round1(ingredient.fatPer100g * factor),
  };
}

export function sumIngredientMacros(ingredients: (RecipeIngredientFields | RecipeIngredientRecord)[]): IngredientMacros {
  return ingredients.reduce(
    (totals, ing) => {
      const m = computeIngredientMacros(ing);
      return {
        protein: totals.protein + m.protein,
        calories: totals.calories + m.calories,
        carbs: totals.carbs + m.carbs,
        fat: totals.fat + m.fat,
      };
    },
    { protein: 0, calories: 0, carbs: 0, fat: 0 },
  );
}

export async function getIngredientsForRecipe(recipeId: string): Promise<RecipeIngredientRecord[]> {
  return db.recipeIngredients.where("recipeId").equals(recipeId).sortBy("sortOrder");
}

/**
 * Creates or replaces a recipe's full ingredient breakdown, recomputing its
 * per-serving macros from the summed ingredients divided by servings. Used by
 * the ingredient-based recipe builder — recipes entered via the flat manual
 * form never get rows here and keep editing through updateRecipe instead.
 */
export async function saveRecipeWithIngredients(
  recipeId: string | null,
  name: string,
  servings: number,
  ingredients: RecipeIngredientFields[],
): Promise<string> {
  const totals = sumIngredientMacros(ingredients);
  const perServing = {
    name,
    servings,
    proteinPerServing: round1(totals.protein / servings),
    caloriesPerServing: round1(totals.calories / servings),
    carbsPerServing: round1(totals.carbs / servings),
    fatPerServing: round1(totals.fat / servings),
  };

  const micros = await computeRecipeMicros(ingredients, servings);
  const id = recipeId ?? makeId("recipe");
  await db.transaction("rw", [db.recipes, db.recipeIngredients], async () => {
    if (recipeId) {
      await db.recipes.update(recipeId, { ...perServing, micros });
      await db.recipeIngredients.where("recipeId").equals(recipeId).delete();
    } else {
      await db.recipes.add({ id, ...perServing, createdAt: new Date().toISOString(), ...(micros ? { micros } : {}) });
    }
    for (const [index, ing] of ingredients.entries()) {
      const base = { id: makeId("ingredient"), recipeId: id, sortOrder: index, description: ing.description };
      const row: RecipeIngredientRecord =
        ing.source === "recipe"
          ? {
              ...base,
              source: "recipe",
              subRecipeId: ing.subRecipeId,
              servings: ing.servings,
              proteinPerServing: ing.proteinPerServing,
              caloriesPerServing: ing.caloriesPerServing,
              carbsPerServing: ing.carbsPerServing,
              fatPerServing: ing.fatPerServing,
              ...(ing.micros ? { micros: ing.micros } : {}),
            }
          : ing.source === "usda"
          ? {
              ...base,
              source: "usda",
              fdcId: ing.fdcId,
              quantity: ing.quantity,
              unitLabel: ing.unitLabel,
              gramsPerUnit: ing.gramsPerUnit,
              proteinPer100g: ing.proteinPer100g,
              caloriesPer100g: ing.caloriesPer100g,
              carbsPer100g: ing.carbsPer100g,
              fatPer100g: ing.fatPer100g,
            }
          : {
              ...base,
              source: "manual",
              amountLabel: ing.amountLabel,
              protein: ing.protein,
              calories: ing.calories,
              carbs: ing.carbs,
              fat: ing.fat,
              ...(ing.micros && Object.keys(ing.micros).length > 0 ? { micros: ing.micros } : {}),
            };
      await db.recipeIngredients.add(row);
    }
  });
  return id;
}

/**
 * Snapshots the recipe's current per-serving macros onto a new log entry —
 * later edits to the recipe won't change this. mealType defaults to "other"
 * until the meal-grouped log UI lands and every caller passes a real one.
 */
export async function logFood(
  recipe: RecipeRecord,
  loggedDate: string,
  servings: number,
  mealType: MealType = "other",
): Promise<void> {
  const entry: FoodLogEntryRecord = {
    id: makeId("foodlog"),
    ...(recipe.micros ? { micros: recipeMicrosToLogMicros(recipe.micros) } : {}),
    recipeId: recipe.id,
    recipeName: recipe.name,
    proteinPerServing: recipe.proteinPerServing,
    caloriesPerServing: recipe.caloriesPerServing,
    carbsPerServing: recipe.carbsPerServing,
    fatPerServing: recipe.fatPerServing,
    servings,
    mealType,
    loggedDate,
    loggedAt: new Date().toISOString(),
  };
  await db.foodLogEntries.add(entry);
}

/**
 * Logs a USDA/Open Food Facts match directly, not tied to any saved recipe.
 * Macros are already scaled to the confirmed gram amount. mealType defaults
 * to "other" until the meal-grouped log UI lands (see logFood).
 */
export async function logQuickFood(
  description: string,
  macros: { protein: number; calories: number; carbs: number; fat: number },
  loggedDate: string,
  mealType: MealType = "other",
  micros?: FoodLogMicrosRecord,
  /** Set when the entry comes from a saved recipe; then `macros`/`micros` are per serving and `servings` is the count eaten (same shape as logFood). */
  recipeId: string | null = null,
  servings = 1,
): Promise<void> {
  const entry: FoodLogEntryRecord = {
    id: makeId("foodlog"),
    ...(micros ? { micros } : {}),
    recipeId,
    recipeName: description,
    proteinPerServing: macros.protein,
    caloriesPerServing: macros.calories,
    carbsPerServing: macros.carbs,
    fatPerServing: macros.fat,
    servings,
    mealType,
    loggedDate,
    loggedAt: new Date().toISOString(),
  };
  await db.foodLogEntries.add(entry);
}

const NUTRITION_SETTINGS_ID = "singleton";

export async function getUsdaApiKey(): Promise<string | null> {
  const settings = await db.nutritionSettings.get(NUTRITION_SETTINGS_ID);
  return settings?.usdaApiKey ?? null;
}

export async function setUsdaApiKey(usdaApiKey: string | null): Promise<void> {
  await db.nutritionSettings.put({ id: NUTRITION_SETTINGS_ID, usdaApiKey });
}

export async function updateLogEntryServings(entryId: string, servings: number): Promise<void> {
  await db.foodLogEntries.update(entryId, { servings });
}

export async function deleteLogEntry(entryId: string): Promise<void> {
  await db.foodLogEntries.delete(entryId);
}

/** mealType is defaulted here, not backfilled in the DB, so an entry logged before the field existed still reads as valid instead of needing a migration (same pattern as getGoalSettings). */
function withMealTypeDefault(entry: FoodLogEntryRecord): FoodLogEntryRecord {
  return entry.mealType ? entry : { ...entry, mealType: "other" };
}

export async function getLogEntriesForDate(loggedDate: string): Promise<FoodLogEntryRecord[]> {
  const entries = await db.foodLogEntries.where("loggedDate").equals(loggedDate).sortBy("loggedAt");
  return entries.map(withMealTypeDefault);
}

export async function getLogEntriesInRange(startISO: string, endISO: string): Promise<FoodLogEntryRecord[]> {
  const entries = await db.foodLogEntries.where("loggedDate").between(startISO, endISO, true, true).toArray();
  return entries.map(withMealTypeDefault);
}

/** Full logged history, unsorted — used by the Data Dashboard's daily-protein line, which groups by loggedDate itself. */
export async function getAllFoodLogEntries(): Promise<FoodLogEntryRecord[]> {
  const entries = await db.foodLogEntries.toArray();
  return entries.map(withMealTypeDefault);
}

export interface DailyTotals {
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
}

export function computeDailyTotals(entries: FoodLogEntryRecord[]): DailyTotals {
  return entries.reduce(
    (totals, e) => ({
      protein: totals.protein + e.proteinPerServing * e.servings,
      calories: totals.calories + e.caloriesPerServing * e.servings,
      carbs: totals.carbs + e.carbsPerServing * e.servings,
      fat: totals.fat + e.fatPerServing * e.servings,
    }),
    { protein: 0, calories: 0, carbs: 0, fat: 0 },
  );
}
