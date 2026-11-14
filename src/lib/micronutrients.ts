/**
 * Micronutrient definitions and USDA FoodData Central extraction. Pure — no
 * Dexie or fetch — so the same code is usable from the DB layer, components,
 * and scripts.
 */

export type MicroUnit = "mg" | "mcg";

export interface MicroDef {
  key: string;
  label: string;
  /** USDA nutrient id (the `nutrient.id` in /food/{fdcId} foodNutrients). */
  usdaId: number;
  unit: MicroUnit;
}

/**
 * Folate is tracked twice on purpose: 1177 (total folate) as requested, and
 * 1190 (DFE) because the DRI is in dietary folate equivalents — percent of
 * target is only meaningful against DFE (see dri.ts, which targets folateDfe).
 */
export const MICRO_DEFS = [
  { key: "calcium", label: "Calcium", usdaId: 1087, unit: "mg" },
  { key: "iron", label: "Iron", usdaId: 1089, unit: "mg" },
  { key: "magnesium", label: "Magnesium", usdaId: 1090, unit: "mg" },
  { key: "phosphorus", label: "Phosphorus", usdaId: 1091, unit: "mg" },
  { key: "potassium", label: "Potassium", usdaId: 1092, unit: "mg" },
  { key: "sodium", label: "Sodium", usdaId: 1093, unit: "mg" },
  { key: "zinc", label: "Zinc", usdaId: 1095, unit: "mg" },
  { key: "copper", label: "Copper", usdaId: 1098, unit: "mg" },
  { key: "selenium", label: "Selenium", usdaId: 1103, unit: "mcg" },
  { key: "vitaminARae", label: "Vitamin A (RAE)", usdaId: 1106, unit: "mcg" },
  { key: "vitaminE", label: "Vitamin E", usdaId: 1109, unit: "mg" },
  { key: "vitaminD", label: "Vitamin D (D2+D3)", usdaId: 1114, unit: "mcg" },
  { key: "vitaminC", label: "Vitamin C", usdaId: 1162, unit: "mg" },
  { key: "thiamin", label: "Thiamin", usdaId: 1165, unit: "mg" },
  { key: "riboflavin", label: "Riboflavin", usdaId: 1166, unit: "mg" },
  { key: "niacin", label: "Niacin", usdaId: 1167, unit: "mg" },
  { key: "vitaminB6", label: "Vitamin B6", usdaId: 1175, unit: "mg" },
  { key: "folateTotal", label: "Folate (total)", usdaId: 1177, unit: "mcg" },
  { key: "folateDfe", label: "Folate (DFE)", usdaId: 1190, unit: "mcg" },
  { key: "vitaminB12", label: "Vitamin B12", usdaId: 1178, unit: "mcg" },
  { key: "choline", label: "Choline", usdaId: 1180, unit: "mg" },
  { key: "vitaminK", label: "Vitamin K", usdaId: 1185, unit: "mcg" },
] as const satisfies readonly MicroDef[];

export type MicroKey = (typeof MICRO_DEFS)[number]["key"];

/** null = unknown (the food's record has no value for it); 0 = analyzed and contains none. */
export type MicroValues = Record<MicroKey, number | null>;

/** Amounts a user entered by hand (supplement doses, manual recipe ingredients), in each nutrient's DRI unit. Absent = not specified. */
export type MicroAmounts = Partial<Record<MicroKey, number>>;

/** Supplement labels give vitamin D in IU; the DRI and USDA id 1114 are in mcg. */
export const VITAMIN_D_IU_PER_MCG = 40;

/** Nutrients a user can type in by hand — total folate is skipped since the DRI (and the daily list) use DFE. */
export const MANUAL_MICRO_DEFS = MICRO_DEFS.filter((d) => d.key !== "folateTotal");

export function emptyMicroValues(): MicroValues {
  return Object.fromEntries(MICRO_DEFS.map((d) => [d.key, null])) as MicroValues;
}

export interface UsdaNutrientRow {
  nutrient?: { id?: number; unitName?: string };
  amount?: number;
}

/** Converts a USDA value in its reported unit to the DRI unit, or null if the unit isn't one we can convert (e.g. IU). */
function toUnit(value: number, usdaUnit: string | undefined, target: MicroUnit): number | null {
  const u = (usdaUnit ?? "").trim().toLowerCase();
  if (u === "mg") return target === "mg" ? value : value * 1000;
  if (u === "µg" || u === "μg" || u === "ug" || u === "mcg") return target === "mcg" ? value : value / 1000;
  if (u === "g") return target === "mg" ? value * 1000 : value * 1_000_000;
  return null;
}

/**
 * Pulls the tracked micronutrients out of a /food/{fdcId} foodNutrients array,
 * per 100 g (USDA reports every data type, Branded included, per 100 g in this
 * array — the serving-size figures live in labelNutrients). An id absent from
 * the payload stays null; a present value, including 0, is kept as-is.
 */
export function extractMicros(rows: UsdaNutrientRow[] | undefined): MicroValues {
  const out = emptyMicroValues();
  for (const def of MICRO_DEFS) {
    const row = rows?.find((r) => r.nutrient?.id === def.usdaId);
    if (!row || typeof row.amount !== "number") continue;
    out[def.key] = toUnit(row.amount, row.nutrient?.unitName, def.unit);
  }
  return out;
}

/** Scales per-basis nutrient values to the amount eaten. */
export function scaleMicros(per100g: MicroValues, gramsEaten: number, basisAmountG = 100): MicroValues {
  const factor = gramsEaten / basisAmountG;
  const out = emptyMicroValues();
  for (const def of MICRO_DEFS) {
    const v = per100g[def.key];
    out[def.key] = v === null ? null : Math.round(v * factor * 1000) / 1000;
  }
  return out;
}

/** Nutrients that count toward "does this food have all its micronutrients". Folate is one slot, satisfied by either total or DFE. */
const COVERAGE_DEFS = MICRO_DEFS.filter((d) => d.key !== "folateTotal");

/** How many micronutrient slots a food can have filled (21: folate is one slot). */
export const MICRO_COVERAGE_TOTAL = COVERAGE_DEFS.length;

/** Labels of the tracked micronutrients a food has no value for, given per-100g values (null = missing). */
export function missingMicroLabels(values: MicroValues): string[] {
  return COVERAGE_DEFS.filter((d) => {
    if (d.key === "folateDfe") return values.folateDfe === null && values.folateTotal === null;
    return values[d.key] === null;
  }).map((d) => (d.key === "folateDfe" ? "Folate" : d.label));
}

/** Same check against a search-result foodNutrients list (nutrientId/value rows), so the result list can be flagged without fetching every food's full record. */
export function missingMicroLabelsFromSearch(rows: { nutrientId?: number; value?: number }[] | undefined): string[] {
  const values = emptyMicroValues();
  for (const def of MICRO_DEFS) {
    const row = rows?.find((r) => r.nutrientId === def.usdaId);
    if (row && typeof row.value === "number") values[def.key] = row.value;
  }
  return missingMicroLabels(values);
}
