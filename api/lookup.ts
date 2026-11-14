import { callTool, guard, json, readBody, usdaSearch } from "./_lib.js";

/** Wide enough that a complete generic entry isn't cut off behind sparse ones (list stays Foundation > SR Legacy > Survey > Branded). */
const TOP_N = 10;

/**
 * USDA nutrient ids of the 21 tracked micronutrient slots. Mirrors MICRO_DEFS in
 * src/lib/micronutrients.ts (api/ can't import from src/); folate is one slot, filled by either 1190 or 1177.
 */
const MICRO_SLOT_IDS: number[][] = [
  [1087], [1089], [1090], [1091], [1092], [1093], [1095], [1098], [1103], [1106], [1109],
  [1114], [1162], [1165], [1166], [1167], [1175], [1190, 1177], [1178], [1180], [1185],
];

/** How many of the 21 slots this search listing has a numeric value for. */
function microScore(nutrients: unknown[] | undefined): number {
  const rows = (nutrients ?? []) as { nutrientId?: number; value?: number }[];
  return MICRO_SLOT_IDS.filter((ids) => rows.some((r) => ids.includes(r.nutrientId ?? -1) && typeof r.value === "number")).length;
}

/** USDA search, then Claude picks the best of the top few by description only (never by nutrition numbers). */
export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ query?: string; original?: string }>(request);
  const query = body?.query?.trim();
  if (!query || query.length > 200) return json({ error: "Provide a query." }, 400);
  try {
    const foods = (await usdaSearch(query)).slice(0, TOP_N);
    if (foods.length === 0) return json({ foods: [], pickedFdcId: null });
    let pickedFdcId: number = foods[0].fdcId;
    if (foods.length > 1) {
      try {
        const list = foods
          .map(
            (f, i) =>
              `${i}: ${f.description ?? "?"}${f.brandOwner ? ` (${f.brandOwner})` : ""} [${f.dataType ?? "?"}] ${microScore(f.foodNutrients)}/${MICRO_SLOT_IDS.length} micros`,
          )
          .join("\n");
        const out = await callTool<{ index: number }>({
          system:
            "Pick the database entry that best matches what the user ate. Food identity comes first: respect raw vs cooked in the user's words, and prefer plain generic entries over branded or prepared dishes unless the user named a brand. " +
            `Each candidate shows how many of ${MICRO_SLOT_IDS.length} tracked micronutrients its listing reports (e.g. 19/21 micros). Use that ONLY as a tiebreaker: among entries that match the user's food equally well, choose the one with more micronutrients. Never choose a worse-matching food because it has more nutrients.`,
          user: `User wrote: "${body?.original ?? query}"\nSearch: "${query}"\nCandidates:\n${list}`,
          toolName: "pick_match",
          description: "Choose the best matching candidate by index.",
          schema: { type: "object", properties: { index: { type: "integer" } }, required: ["index"] },
          maxTokens: 64,
        });
        if (Number.isInteger(out.index) && out.index >= 0 && out.index < foods.length) pickedFdcId = foods[out.index].fdcId;
      } catch {
        // Fall back to USDA's own top (already type-prioritized) result.
      }
    }
    // The client derives each candidate's "N of 21 micros" badge from the same foodNutrients it receives here.
    return json({ foods, pickedFdcId });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Lookup failed." }, 502);
  }
}
