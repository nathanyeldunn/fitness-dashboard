import { guard, json, offBarcode, readBody, usdaSearch } from "./_lib.js";

/**
 * Barcode (UPC/EAN) lookup. Open Food Facts first (exact code match), then USDA Branded Foods,
 * whose entries carry the same code in gtinUpc. Never AI: the numbers come straight from the database.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ code?: string }>(request);
  const code = String(body?.code ?? "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) return json({ error: "That doesn't look like a barcode (8–14 digits)." }, 400);
  let offError: string | null = null;
  try {
    const product = await offBarcode(code);
    if (product) return json({ product, foods: [] });
  } catch (e) {
    offError = e instanceof Error ? e.message : "Open Food Facts failed.";
  }
  try {
    // USDA stores UPC-A with or without a leading zero; match on the trailing digits.
    const tail = code.replace(/^0+/, "");
    const foods = (await usdaSearch(code)).filter((f) => {
      const g = String((f as { gtinUpc?: string }).gtinUpc ?? "").replace(/^0+/, "");
      return g !== "" && g === tail;
    });
    if (foods.length > 0) return json({ product: null, foods });
  } catch (e) {
    return json({ error: offError ?? (e instanceof Error ? e.message : "Lookup failed.") }, 502);
  }
  if (offError) return json({ error: offError }, 502);
  return json({ product: null, foods: [] });
}
