import { callTool, guard, json, offSearch, readBody } from "./_lib.js";

const TOP_N = 10;

/** Fallback database (Open Food Facts): search, then Claude picks the best of the top few by description only (never by nutrition numbers). */
export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ query?: string; original?: string }>(request);
  const query = body?.query?.trim();
  if (!query || query.length > 200) return json({ error: "Provide a query." }, 400);
  try {
    const products = (await offSearch(query)).slice(0, TOP_N);
    if (products.length === 0) return json({ products: [], pickedCode: null });
    let pickedCode = products[0].code;
    if (products.length > 1) {
      try {
        const list = products
          .map((p, i) => `${i}: ${p.name}${p.brand ? ` (${p.brand})` : ""} ${Object.values(p.micros).filter((v) => v !== null).length}/21 micros`)
          .join("\n");
        const out = await callTool<{ index: number }>({
          system:
            "Pick the product that best matches what the user ate. Food identity comes first: if the user named a brand, pick that brand; otherwise prefer the plainest, most generic product. Respect flavor and raw vs cooked in the user's words. " +
            "Each candidate shows how many of 21 tracked micronutrients it reports. Use that ONLY as a tiebreaker among equally good matches. Never choose a worse match because it has more nutrients.",
          user: `User wrote: "${body?.original ?? query}"\nSearch: "${query}"\nCandidates:\n${list}`,
          toolName: "pick_match",
          description: "Choose the best matching candidate by index.",
          schema: { type: "object", properties: { index: { type: "integer" } }, required: ["index"] },
          maxTokens: 64,
        });
        if (Number.isInteger(out.index) && out.index >= 0 && out.index < products.length) pickedCode = products[out.index].code;
      } catch {
        // Fall back to the first (most-scanned) product.
      }
    }
    return json({ products, pickedCode });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Lookup failed." }, 502);
  }
}
