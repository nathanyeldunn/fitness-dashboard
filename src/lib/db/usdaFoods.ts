import { db } from "./database";
import { fetchFoodDetail, parseFoodDetail } from "../foodSearch";
import { proxyFoodDetail } from "../aiApi";
import { emptyMicroValues, scaleMicros, type MicroValues } from "../micronutrients";
import type { FoodLogMicrosRecord, UsdaFoodCacheRecord } from "./schema";

/** Returns the cached full FDC record, fetching and caching it on first use. */
export async function getFoodDetail(fdcId: string, apiKey: string): Promise<UsdaFoodCacheRecord> {
  const cached = await db.usdaFoods.get(fdcId);
  if (cached) return cached;
  const fresh = await fetchFoodDetail(fdcId, apiKey);
  await db.usdaFoods.put(fresh);
  return fresh;
}

/** Same cache as getFoodDetail, but fetched through the server proxy (no client-side USDA key). */
export async function getFoodDetailViaProxy(fdcId: string): Promise<UsdaFoodCacheRecord> {
  const cached = await db.usdaFoods.get(fdcId);
  if (cached) return cached;
  const fresh = parseFoodDetail(fdcId, await proxyFoodDetail(fdcId));
  await db.usdaFoods.put(fresh);
  return fresh;
}

/**
 * Builds the per-entry micronutrient snapshot for `gramsEaten` of a food.
 * Every FDC data type reports foodNutrients per 100 g (Branded included; its
 * per-serving figures are only in labelNutrients), so the basis is 100 g.
 * A Branded label given in a non-gram unit (e.g. mL) has a per-100 mL basis we
 * can't convert without a density, so those are logged but marked incomplete.
 */
export function buildMicrosSnapshot(
  detail: UsdaFoodCacheRecord,
  gramsEaten: number | null,
): FoodLogMicrosRecord {
  const basisAmountG = 100;
  const nonGramBasis =
    detail.dataType === "Branded" && !!detail.servingSizeUnit && !/^g(ram)?s?$|^grm$/i.test(detail.servingSizeUnit.trim());
  const base = { fdcId: detail.fdcId, dataType: detail.dataType, basisAmountG };
  if (gramsEaten === null || !(gramsEaten > 0) || nonGramBasis) {
    return { ...base, gramsEaten: gramsEaten ?? 0, incomplete: true, values: emptyMicroValues() };
  }
  const per = scaleMicros(detail.nutrientsPer100g, gramsEaten, basisAmountG);
  return { ...base, gramsEaten, incomplete: false, values: per };
}

/** An all-null micro value set (unknown for everything). */
export function buildNullMicros(): MicroValues {
  return emptyMicroValues();
}
