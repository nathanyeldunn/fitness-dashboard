import { db } from "./database";
import { buildNullMicros, getFoodDetailViaProxy } from "./usdaFoods";
import { MICRO_DEFS, scaleMicros, type MicroAmounts, type MicroValues } from "../micronutrients";
import type { FoodLogMicrosRecord, RecipeIngredientRecord, RecipeMicrosRecord } from "./schema";
import type { RecipeIngredientFields } from "./nutrition";

type AnyIngredient = RecipeIngredientFields | RecipeIngredientRecord;

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Hand-entered per-serving amounts (flat recipes) as a recipe micros record, or undefined when nothing was entered. */
export function recipeMicrosFromAmounts(amounts: MicroAmounts | undefined): RecipeMicrosRecord | undefined {
  if (!amounts || Object.keys(amounts).length === 0) return undefined;
  const values = buildNullMicros();
  for (const def of MICRO_DEFS) {
    const v = amounts[def.key];
    if (v !== undefined) values[def.key] = v;
  }
  return { values, ingredientsWithData: 1, ingredientCount: 1, computedAt: new Date().toISOString() };
}

/** Non-null values of a recipe's micros as editable amounts. */
export function recipeMicrosToAmounts(micros: RecipeMicrosRecord | undefined): MicroAmounts {
  const out: MicroAmounts = {};
  if (!micros) return out;
  for (const def of MICRO_DEFS) {
    const v = micros.values[def.key];
    if (v !== null) out[def.key] = v;
  }
  return out;
}

/**
 * Per-serving micronutrients for an ingredient-built recipe. USDA ingredients
 * use the cached FDC record scaled to the grams in the recipe (an ingredient
 * whose record isn't cached yet contributes nothing — see backfillRecipeMicros);
 * manual ingredients use whatever label values were typed in. A nutrient no
 * ingredient had data for stays null; one only some ingredients had is a sum of
 * the known parts. Returns undefined when no ingredient had any data.
 */
export async function computeRecipeMicros(ingredients: AnyIngredient[], servings: number): Promise<RecipeMicrosRecord | undefined> {
  const sums = buildNullMicros();
  let withData = 0;
  for (const ing of ingredients) {
    let values: MicroValues | null = null;
    if (ing.source === "recipe") {
      if (ing.micros) values = scaleMicros(ing.micros, ing.servings, 1);
    } else if (ing.source === "usda") {
      const detail = await db.usdaFoods.get(ing.fdcId);
      if (detail) values = scaleMicros(detail.nutrientsPer100g, ing.quantity * ing.gramsPerUnit);
    } else if (ing.micros && Object.keys(ing.micros).length > 0) {
      values = buildNullMicros();
      for (const def of MICRO_DEFS) {
        const v = ing.micros[def.key];
        if (v !== undefined) values[def.key] = v;
      }
    }
    if (!values) continue;
    let any = false;
    for (const def of MICRO_DEFS) {
      const v = values[def.key];
      if (v === null) continue;
      sums[def.key] = (sums[def.key] ?? 0) + v;
      any = true;
    }
    if (any) withData += 1;
  }
  if (withData === 0) return undefined;
  const values = buildNullMicros();
  for (const def of MICRO_DEFS) {
    const v = sums[def.key];
    values[def.key] = v === null ? null : round3(v / servings);
  }
  return { values, ingredientsWithData: withData, ingredientCount: ingredients.length, computedAt: new Date().toISOString() };
}

/** A recipe's per-serving micros as a log-entry snapshot (the entry's `servings` multiplies it in rollups). */
export function recipeMicrosToLogMicros(micros: RecipeMicrosRecord): FoodLogMicrosRecord {
  return {
    fdcId: null,
    dataType: "Recipe",
    gramsEaten: null,
    basisAmountG: null,
    incomplete: false,
    coverage: { withData: micros.ingredientsWithData, total: micros.ingredientCount },
    values: micros.values,
  };
}

export interface BackfillResult {
  recipesUpdated: number;
  foodsFetched: number;
  foodsFailed: number;
}

/**
 * Explicit, user-triggered pass: fetches (and caches) the USDA record for every
 * USDA ingredient not yet cached, then recomputes micros for every
 * ingredient-built recipe. Flat per-serving recipes have no ingredients and are
 * left as-is. A failed fetch leaves that ingredient counted as "no data".
 */
export async function backfillRecipeMicros(): Promise<BackfillResult> {
  const result: BackfillResult = { recipesUpdated: 0, foodsFetched: 0, foodsFailed: 0 };
  const recipes = await db.recipes.toArray();
  for (const recipe of recipes) {
    const ingredients = await db.recipeIngredients.where("recipeId").equals(recipe.id).toArray();
    if (ingredients.length === 0) continue;
    for (const ing of ingredients) {
      if (ing.source !== "usda" || (await db.usdaFoods.get(ing.fdcId))) continue;
      try {
        await getFoodDetailViaProxy(ing.fdcId);
        result.foodsFetched += 1;
      } catch {
        result.foodsFailed += 1;
      }
    }
    const micros = await computeRecipeMicros(ingredients, recipe.servings ?? 1);
    await db.recipes.update(recipe.id, { micros });
    if (micros) result.recipesUpdated += 1;
  }
  return result;
}

/** How many past log entries came from a recipe that now has micros — i.e. what recalculatePastRecipeLogs would touch. */
export async function countRecalculableRecipeLogs(): Promise<number> {
  const withMicros = new Set((await db.recipes.toArray()).filter((r) => r.micros).map((r) => r.id));
  if (withMicros.size === 0) return 0;
  return db.foodLogEntries.filter((e) => e.recipeId !== null && withMicros.has(e.recipeId)).count();
}

/**
 * Re-snapshots each recipe's current micros onto every past log entry made from
 * it. Macros on those entries are left exactly as logged. Entries from deleted
 * recipes, from recipes with no micros, and quick-lookup entries (which never
 * kept their FDC id) can't be recalculated and are skipped.
 */
export async function recalculatePastRecipeLogs(): Promise<number> {
  let updated = 0;
  for (const recipe of await db.recipes.toArray()) {
    if (!recipe.micros) continue;
    updated += await db.foodLogEntries
      .where("recipeId")
      .equals(recipe.id)
      .modify({ micros: recipeMicrosToLogMicros(recipe.micros) });
  }
  return updated;
}
