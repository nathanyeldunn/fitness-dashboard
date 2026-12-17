import { GRAMS_PORTION, type FoodPortion, type FoodSearchResult } from "./foodSearch";
import { emptyMicroValues, MICRO_COVERAGE_TOTAL, missingMicroLabels, MICRO_DEFS, type MicroValues } from "./micronutrients";
import type { OffProductApi, WebFoodApi } from "./aiApi";
import type { CustomFoodRecord, FoodMatchRecord, RecipeMicrosRecord, RecipeRecord } from "./db/schema";

export interface BasisMacros {
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
}

/**
 * A food the user entered or saved — checked before USDA. `macros` are for `basisAmount` units:
 * 100 g for gram-convertible foods, or exactly 1 serving for `servingOnly` foods (custom without a
 * gram weight, recipes), whose only unit is the serving and which never offer weight units.
 */
export interface LocalFoodCandidate {
  /** "web": a restaurant or brand item's published numbers, per serving. */
  source: "custom" | "recipe" | "web";
  id: string;
  description: string;
  brand: null;
  /** Web only: the page the numbers came from, and the few micronutrients it lists. */
  url?: string;
  webMicros?: Record<string, number>;
  servingOnly: boolean;
  macros: BasisMacros;
  basisAmount: 100 | 1;
  /** Units this food can be logged in (serving-only foods: just the serving). */
  portions: FoodPortion[];
  /** Recipes only: per-serving micronutrients, carried onto the log entry. */
  recipeMicros?: RecipeMicrosRecord;
}

/** An Open Food Facts product (community data), used when USDA has nothing or the user asks for more. Macros are per 100 g. */
export interface OffFoodCandidate {
  source: "off";
  id: string;
  description: string;
  brand: string | null;
  proteinPer100g: number;
  caloriesPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  servingGrams: number | null;
  servingLabel: string | null;
  microsPer100g: MicroValues;
  microsMissing: string[];
  microCount: number;
  microTotal: number;
}

/** One match offered in the review screen, from any source. */
export type FoodCandidate = FoodSearchResult | OffFoodCandidate | LocalFoodCandidate;

export function isLocalCandidate(c: FoodCandidate): c is LocalFoodCandidate {
  return c.source === "custom" || c.source === "recipe" || c.source === "web";
}

export function offCandidate(
  p: Pick<OffProductApi, "code" | "name" | "brand" | "servingGrams" | "servingLabel"> & { protein: number; calories: number; carbs: number; fat: number },
  micros: MicroValues,
): OffFoodCandidate {
  const missing = missingMicroLabels(micros);
  return {
    source: "off", id: p.code, description: p.name, brand: p.brand,
    proteinPer100g: p.protein, caloriesPer100g: p.calories, carbsPer100g: p.carbs, fatPer100g: p.fat,
    servingGrams: p.servingGrams, servingLabel: p.servingLabel,
    microsPer100g: micros, microsMissing: missing, microCount: MICRO_COVERAGE_TOTAL - missing.length, microTotal: MICRO_COVERAGE_TOTAL,
  };
}

export function offCandidateFromApi(p: OffProductApi): OffFoodCandidate {
  const micros = emptyMicroValues();
  for (const def of MICRO_DEFS) {
    const v = p.micros[def.key];
    if (typeof v === "number") micros[def.key] = v;
  }
  return offCandidate(p, micros);
}

/** Macros for `amount` of the candidate's base unit (grams for USDA / gram-convertible foods, servings for serving-only). */
export function macrosForAmount(c: FoodCandidate, amount: number): BasisMacros {
  const base: BasisMacros & { per: number } = isLocalCandidate(c)
    ? { ...c.macros, per: c.basisAmount }
    : { protein: c.proteinPer100g, calories: c.caloriesPer100g, carbs: c.carbsPer100g, fat: c.fatPer100g, per: 100 };
  const f = amount / base.per;
  const r = (n: number) => Math.round(n * f * 10) / 10;
  return { protein: r(base.protein), calories: r(base.calories), carbs: r(base.carbs), fat: r(base.fat) };
}

/** A cached USDA match as a candidate, so the listing/pick calls can be skipped. */
export function candidateFromMatch(m: FoodMatchRecord): FoodSearchResult | OffFoodCandidate | null {
  if (!m.per100g) return null;
  if (m.source === "off") {
    if (!m.off) return null;
    return offCandidate(
      { code: m.refId, name: m.description, brand: m.brand, servingGrams: m.off.servingGrams, servingLabel: m.off.servingLabel,
        protein: m.per100g.protein, calories: m.per100g.calories, carbs: m.per100g.carbs, fat: m.per100g.fat },
      m.off.micros,
    );
  }
  if (m.source !== "usda") return null;
  return {
    source: "usda",
    id: m.refId,
    description: m.description,
    brand: m.brand,
    proteinPer100g: m.per100g.protein,
    caloriesPer100g: m.per100g.calories,
    carbsPer100g: m.per100g.carbs,
    fatPer100g: m.per100g.fat,
    microsMissing: [],
    microCount: 0,
    microTotal: 0,
  };
}

export function webCandidate(f: Omit<WebFoodApi, "name" | "brand"> & { description: string }): LocalFoodCandidate {
  return {
    source: "web", id: f.sourceUrl + "#" + f.description, description: f.description, brand: null, servingOnly: true, basisAmount: 1,
    macros: { protein: f.protein, calories: f.calories, carbs: f.carbs, fat: f.fat },
    portions: [{ label: f.servingLabel, gramsPerUnit: 1 }],
    url: f.sourceUrl,
    webMicros: f.micros,
  };
}

export function customFoodCandidate(f: CustomFoodRecord): LocalFoodCandidate {
  const servingLabel = f.servingLabel?.trim() || "serving";
  const grams = f.servingGrams && f.servingGrams > 0 ? f.servingGrams : null;
  // Normalize to per 100 g whenever a gram weight exists, so weight units and servings both work.
  if (f.basis === "per100g" || grams) {
    const factor = f.basis === "per100g" ? 1 : 100 / (grams as number);
    const r = (n: number) => Math.round(n * factor * 100) / 100;
    return {
      source: "custom", id: f.id, description: f.name, brand: null, servingOnly: false, basisAmount: 100,
      macros: { protein: r(f.protein), calories: r(f.calories), carbs: r(f.carbs), fat: r(f.fat) },
      portions: grams ? [{ label: servingLabel, gramsPerUnit: grams }, GRAMS_PORTION] : [GRAMS_PORTION],
    };
  }
  return {
    source: "custom", id: f.id, description: f.name, brand: null, servingOnly: true, basisAmount: 1,
    macros: { protein: f.protein, calories: f.calories, carbs: f.carbs, fat: f.fat },
    portions: [{ label: servingLabel, gramsPerUnit: 1 }],
  };
}

export function recipeCandidate(r: RecipeRecord): LocalFoodCandidate {
  return {
    source: "recipe", id: r.id, description: r.name, brand: null, servingOnly: true, basisAmount: 1,
    macros: { protein: r.proteinPerServing, calories: r.caloriesPerServing, carbs: r.carbsPerServing, fat: r.fatPerServing },
    portions: [{ label: "serving", gramsPerUnit: 1 }],
    ...(r.micros ? { recipeMicros: r.micros } : {}),
  };
}

const STOPWORDS = new Set(["a", "an", "the", "of", "and", "with", "in", "my"]);

function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !STOPWORDS.has(w))
    .map((w) => (w.length > 3 ? w.replace(/(es|s)$/, "") : w));
}

type Saved = { nicknames?: string };

/** A saved item's name and nicknames, as word lists. */
function namesOf(name: string, item: Saved): string[][] {
  return [name, ...(item.nicknames ?? "").split(",")].map(tokens).filter((t) => t.length > 0);
}

const phraseSetsOf = (phrases: string[]) => phrases.map((p) => new Set(tokens(p))).filter((s) => s.size > 0);

/**
 * Deterministic name match against the user's own foods and recipes: every word of the saved name
 * (or a nickname) must appear in the phrase ("cooked white rice" finds "White rice"; "rice" does NOT find
 * "Rice Krispies Treat"). Exact matches first, then longer (more specific) names; customs before recipes.
 */
export function matchLocalFoods(
  phrases: string[],
  customs: CustomFoodRecord[],
  recipes: RecipeRecord[],
): (LocalFoodCandidate & { exact: boolean })[] {
  const phraseSets = phraseSetsOf(phrases);
  const scored: { c: LocalFoodCandidate; exact: boolean; len: number; rank: number }[] = [];
  const consider = (c: LocalFoodCandidate, item: Saved, rank: number) => {
    let best: { exact: boolean; len: number } | null = null;
    for (const name of namesOf(c.description, item)) {
      for (const set of phraseSets) {
        if (!name.every((w) => set.has(w))) continue;
        const hit = { exact: name.length === set.size, len: name.length };
        if (!best || (hit.exact && !best.exact) || (hit.exact === best.exact && hit.len > best.len)) best = hit;
      }
    }
    if (best) scored.push({ c, ...best, rank });
  };
  customs.forEach((f) => consider(customFoodCandidate(f), f, 0));
  recipes.forEach((r) => consider(recipeCandidate(r), r, 1));
  scored.sort((a, b) => Number(b.exact) - Number(a.exact) || a.rank - b.rank || b.len - a.len);
  return scored.map((s) => ({ ...s.c, exact: s.exact }));
}

/**
 * Saved items the phrase is a shortened name for ("chicken chili" for "White Chicken Chili"), to offer for
 * confirmation. A single word counts only if it is the name's last word ("chili", not "chicken").
 */
export function closeLocalFoods(phrases: string[], customs: CustomFoodRecord[], recipes: RecipeRecord[]): LocalFoodCandidate[] {
  const sets = phraseSetsOf(phrases).map((s) => [...s].filter((w) => w !== "raw" && w !== "cooked"));
  const found: { c: LocalFoodCandidate; extra: number }[] = [];
  const consider = (c: LocalFoodCandidate, item: Saved) => {
    const extras = namesOf(c.description, item).flatMap((name) =>
      sets
        .filter((words) => words.length > 0 && words.every((w) => name.includes(w)) && (words.length > 1 || words[0] === name[name.length - 1]))
        .map((words) => name.length - words.length),
    );
    if (extras.length > 0) found.push({ c, extra: Math.min(...extras) });
  };
  customs.forEach((f) => consider(customFoodCandidate(f), f));
  recipes.forEach((r) => consider(recipeCandidate(r), r));
  return found.sort((a, b) => a.extra - b.extra).map((f) => f.c);
}
