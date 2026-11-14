/**
 * USDA FoodData Central search. Nutrients are reported per 100g of the food.
 *
 * Open Food Facts was tried and dropped: its search endpoints (cgi/search.pl,
 * api/v2/search, search.openfoodfacts.org) all reject direct browser fetch
 * calls with no Access-Control-Allow-Origin header, and this app has no
 * backend to proxy through. USDA's Branded Foods data covers a lot of the
 * packaged-food ground OFF would have, so this is USDA-only for now.
 */

import { extractMicros, missingMicroLabelsFromSearch, type UsdaNutrientRow } from "./micronutrients";
import type { UsdaFoodCacheRecord } from "./db/schema";

export interface FoodSearchResult {
  source: "usda";
  id: string;
  description: string;
  brand: string | null;
  proteinPer100g: number;
  caloriesPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  /** Tracked micronutrients this search listing has no value for (the full record, fetched on selection, is authoritative). */
  microsMissing: string[];
}

/** The confirmed USDA match plus quantity/unit, enough to recompute macros later if just the quantity changes (e.g. "3 eggs" -> "4 eggs") without a fresh search. */
export interface UsdaConfirmedSource {
  fdcId: string;
  quantity: number;
  unitLabel: string;
  gramsPerUnit: number;
  proteinPer100g: number;
  caloriesPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
}

interface UsdaNutrient {
  nutrientId?: number;
  nutrientName?: string;
  value?: number;
  unitName?: string;
}

export interface UsdaFood {
  fdcId: number;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  foodNutrients?: UsdaNutrient[];
  dataType?: string;
}

// USDA's own search relevance mixes generic ingredients in with branded
// products and prepared-dish survey entries — a bare "egg" query surfaces
// candy named "EGG" and compound dishes ("Egg, Benedict") ahead of the plain
// ingredient. Foundation and SR Legacy are USDA's lab-measured generic-food
// datasets (the ones with real foodPortions data, e.g. "1 large" for an egg),
// so a stable re-sort floats them above Survey (FNDDS, prepared dishes) and
// Branded (specific products) without discarding either — a brand-name search
// still finds its product, since nothing else would out-rank it in that case.
const DATA_TYPE_PRIORITY: Record<string, number> = {
  Foundation: 0,
  "SR Legacy": 1,
  "Survey (FNDDS)": 2,
  Branded: 3,
};

function dataTypePriority(dataType: string | undefined): number {
  return dataType !== undefined && dataType in DATA_TYPE_PRIORITY ? DATA_TYPE_PRIORITY[dataType] : 4;
}

interface UsdaSearchResponse {
  foods?: UsdaFood[];
}

/**
 * A unit a food's amount can be logged in, always expressed as grams-per-one-unit
 * so callers can compute total grams as `quantity * gramsPerUnit`. "Grams" is
 * always present as a manual fallback; the rest come from USDA's own measured
 * data for that specific food (see getFoodPortions).
 */
export interface FoodPortion {
  label: string;
  gramsPerUnit: number;
}

export const GRAMS_PORTION: FoodPortion = { label: "Grams", gramsPerUnit: 1 };

const ML_PER_CUP = 236.588;

interface UsdaFoodPortionRaw {
  gramWeight?: number;
  amount?: number;
  modifier?: string;
  portionDescription?: string;
}

export interface UsdaFoodDetail {
  fdcId?: number;
  dataType?: string;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  foodNutrients?: UsdaNutrientRow[];
  foodPortions?: UsdaFoodPortionRaw[];
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
}

// USDA branded-food submissions spell the gram unit inconsistently across
// manufacturers ("g", "GRM", "Gram"), so match loosely rather than exact-match "g".
const GRAM_UNIT = /^g(ram)?s?$|^grm$/i;

// Survey (FNDDS) portions store an internal numeric code in `modifier` (e.g. "64294")
// and put the actual human-readable text in `portionDescription` instead — SR Legacy
// portions do the reverse (human text in `modifier`, no `portionDescription` at all).
// A few FNDDS portionDescriptions are internal nutrient-guideline helpers, not real
// serving sizes (e.g. "Guideline amount per fl oz of beverage"), and get filtered out.
const NUMERIC_CODE = /^\d+$/;
const UNHELPFUL_PORTION = /^guideline amount|^quantity not specified$/i;
const CUP_LABEL = /^(\d+(\.\d+)?\s+)?cup$/i;

function resolvePortionLabel(p: UsdaFoodPortionRaw): string | null {
  const desc = p.portionDescription?.trim();
  if (desc && !UNHELPFUL_PORTION.test(desc)) return desc;
  const modifier = p.modifier?.trim();
  if (modifier && !NUMERIC_CODE.test(modifier)) {
    const amount = p.amount && p.amount !== 1 ? `${p.amount} ` : "";
    return `${amount}${modifier}`;
  }
  return null;
}

/**
 * Fetches the full (non-abridged) FDC record for one food: portions, label
 * serving size, and the tracked micronutrients. Callers should go through
 * getFoodDetail (db/usdaFoods.ts), which caches this by FDC id.
 *
 * A small number of fdcIds returned by USDA's search endpoint 404 here — stale
 * search-index entries USDA's own detail store no longer serves. That's an
 * upstream data gap, not something we can resolve; the caller falls back to
 * manual grams entry when it happens.
 */
export async function fetchFoodDetail(fdcId: string, apiKey: string): Promise<UsdaFoodCacheRecord> {
  const url = `https://api.nal.usda.gov/fdc/v1/food/${encodeURIComponent(fdcId)}?api_key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 403) throw new Error("USDA API key was rejected — double check it's correct.");
    if (res.status === 404) {
      throw new Error("This USDA entry has no serving-size data (a gap in USDA's own data, not this app) — try another search result, or enter grams directly.");
    }
    throw new Error(`USDA food detail failed (${res.status})`);
  }
  return parseFoodDetail(fdcId, await res.json());
}

/** Shapes a raw USDA /food/{fdcId} response into the cached record (shared by direct and proxied fetches). */
export function parseFoodDetail(fdcId: string, data: UsdaFoodDetail): UsdaFoodCacheRecord {
  return {
    id: fdcId,
    fdcId,
    dataType: data.dataType ?? "Unknown",
    description: data.description ?? "Unknown food",
    brand: data.brandOwner ?? data.brandName ?? null,
    servingSize: data.servingSize ?? null,
    servingSizeUnit: data.servingSizeUnit ?? null,
    householdServingFullText: data.householdServingFullText ?? null,
    foodPortions: data.foodPortions ?? [],
    nutrientsPer100g: extractMicros(data.foodNutrients),
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Turns a food's USDA detail into the units a food can be logged in (e.g. "1 large"
 * = 50g for an egg), plus a mL option derived from that food's own "cup" portion
 * when present (gramWeight / 236.588 mL-per-cup = that food's real measured
 * density, not an assumed water density). Branded foods without a portions list
 * fall back to their package label's own gram serving size — but only when that
 * label is itself gram-denominated; a label given in mL is skipped rather than
 * guessed, since branded foods carry no paired gram weight to derive a density from.
 */
export function portionsFromDetail(data: UsdaFoodCacheRecord): FoodPortion[] {
  const portions: FoodPortion[] = [GRAMS_PORTION];

  const resolved = data.foodPortions
    .filter((p) => !!p.gramWeight && p.gramWeight > 0)
    .map((p) => ({ label: resolvePortionLabel(p), gramWeight: p.gramWeight as number }))
    .filter((p): p is { label: string; gramWeight: number } => !!p.label);

  for (const p of resolved) {
    portions.push({ label: p.label, gramsPerUnit: p.gramWeight });
  }

  const cup = resolved.find((p) => CUP_LABEL.test(p.label));
  if (cup) {
    const cupCountMatch = cup.label.match(/^(\d+(\.\d+)?)/);
    const cupCount = cupCountMatch ? parseFloat(cupCountMatch[1]) : 1;
    portions.push({ label: "milliliters", gramsPerUnit: cup.gramWeight / cupCount / ML_PER_CUP });
  }

  if (resolved.length === 0 && data.servingSize && data.servingSizeUnit && GRAM_UNIT.test(data.servingSizeUnit.trim())) {
    const label = data.householdServingFullText?.trim() || "1 serving (label)";
    portions.push({ label, gramsPerUnit: data.servingSize });
  }

  return portions;
}

export async function searchUSDA(query: string, apiKey: string): Promise<FoodSearchResult[]> {
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(query)}&pageSize=25&api_key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 403) throw new Error("USDA API key was rejected — double check it's correct.");
    throw new Error(`USDA search failed (${res.status})`);
  }
  const data: UsdaSearchResponse = await res.json();
  return parseSearchFoods(data.foods ?? []);
}

/** Keeps foods with all four macros, USDA-type-prioritized (stable sort); shared by direct and proxied searches. */
export function parseSearchFoods(rawFoods: UsdaFood[]): FoodSearchResult[] {
  const foods = [...rawFoods].sort((a, b) => dataTypePriority(a.dataType) - dataTypePriority(b.dataType));
  const results: FoodSearchResult[] = [];
  for (const food of foods) {
    const nutrients = food.foodNutrients ?? [];
    const find = (name: string, unit?: string): number | undefined =>
      nutrients.find((n) => n.nutrientName === name && (!unit || n.unitName === unit))?.value;
    const protein = find("Protein");
    const calories = find("Energy", "KCAL");
    const carbs = find("Carbohydrate, by difference");
    const fat = find("Total lipid (fat)");
    if (protein === undefined || calories === undefined || carbs === undefined || fat === undefined) continue;
    results.push({
      source: "usda",
      id: String(food.fdcId),
      description: food.description ?? "Unknown food",
      brand: food.brandOwner ?? food.brandName ?? null,
      proteinPer100g: protein,
      caloriesPer100g: calories,
      carbsPer100g: carbs,
      fatPer100g: fat,
      microsMissing: missingMicroLabelsFromSearch(nutrients),
    });
  }
  return results;
}
