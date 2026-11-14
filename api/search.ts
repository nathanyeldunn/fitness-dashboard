import { guard, json, readBody, usdaSearch } from "./_lib.js";

/** Plain USDA search (no AI): backs the manual Quick lookup and recipe ingredient search. */
export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ query?: string }>(request);
  const query = body?.query?.trim();
  if (!query || query.length > 200) return json({ error: "Provide a query." }, 400);
  try {
    return json({ foods: await usdaSearch(query) });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Search failed." }, 502);
  }
}
