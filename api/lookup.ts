import { callTool, guard, json, readBody, usdaSearch } from "./_lib.js";

const TOP_N = 6;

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
          .map((f, i) => `${i}: ${f.description ?? "?"}${f.brandOwner ? ` (${f.brandOwner})` : ""} [${f.dataType ?? "?"}]`)
          .join("\n");
        const out = await callTool<{ index: number }>({
          system:
            "Pick the database entry that best matches what the user ate. Prefer plain generic entries over branded or prepared dishes unless the user named a brand. Respect raw vs cooked in the user's words.",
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
    return json({ foods, pickedFdcId });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Lookup failed." }, 502);
  }
}
