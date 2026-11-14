import { timingSafeEqual } from "node:crypto";

export const MODEL = "claude-haiku-5-5";
const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-flash-latest";

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

// Basic in-memory limiter. Serverless instances don't share memory, so this is
// a per-instance brake against runaway loops/bugs, not a hard global cap.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 60;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const entry = hits.get(key);
  if (!entry || entry.resetAt <= now) {
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

/** Returns an error Response if the request must be rejected, else null. */
export function guard(request: Request): Response | null {
  const expected = process.env.APP_SECRET;
  if (!expected) return json({ error: "Server is missing APP_SECRET." }, 500);
  const provided = request.headers.get("x-app-secret") ?? "";
  if (!safeEqual(provided, expected)) return json({ error: "Unauthorized." }, 401);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) return json({ error: "Too many requests — slow down." }, 429);
  return null;
}

export async function readBody<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

interface ToolOpts {
  system: string;
  user: string;
  toolName: string;
  description: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}

/** AI_PROVIDER=gemini (default, has a free tier) or anthropic. Output is always schema-constrained JSON. */
export function callTool<T>(opts: ToolOpts): Promise<T> {
  return process.env.AI_PROVIDER === "anthropic" ? callAnthropic<T>(opts) : callGemini<T>(opts);
}

// Gemini's responseSchema wants `nullable: true` rather than type arrays like ["number","null"].
function toGeminiSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toGeminiSchema);
  if (!node || typeof node !== "object") return node;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if (k === "type" && Array.isArray(v)) {
      const types = v.filter((t) => t !== "null");
      out.type = types[0];
      if (types.length < v.length) out.nullable = true;
    } else out[k] = toGeminiSchema(v);
  }
  return out;
}

const GEMINI_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL ?? "gemini-flash-lite-latest";

async function geminiRequest(model: string, apiKey: string, body: string): Promise<Response> {
  const send = async (): Promise<Response> => {
    try {
      return await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
        body,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      // Timed out or network error: surface as a 503 so the caller falls back to the other model.
      return new Response(JSON.stringify({ error: { message: `${model} did not respond in time.` } }), { status: 503 });
    }
  };
  // 503 = model overloaded (common on free tiers): one quick retry before giving up on this model.
  let res = await send();
  if (res.status === 503) {
    await new Promise((r) => setTimeout(r, 800));
    res = await send();
  }
  return res;
}

async function callGemini<T>(opts: ToolOpts): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Server is missing GEMINI_API_KEY.");
  const buildBody = (withThinkingOff: boolean) => JSON.stringify({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: [{ text: opts.user }] }],
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: toGeminiSchema(opts.schema),
      maxOutputTokens: Math.max(opts.maxTokens ?? 1024, 1024),
      temperature: 0,
      ...(withThinkingOff ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
    },
  });
  const body = buildBody(true);
  let res = await geminiRequest(GEMINI_MODEL, apiKey, body);
  let usedModel = GEMINI_MODEL;
  if ((res.status === 503 || res.status === 404) && GEMINI_FALLBACK_MODEL !== GEMINI_MODEL) {
    res = await geminiRequest(GEMINI_FALLBACK_MODEL, apiKey, body);
    usedModel = GEMINI_FALLBACK_MODEL;
  }
  if (res.status === 400) {
    // Some models reject thinkingBudget: retry the same model without it.
    res = await geminiRequest(usedModel, apiKey, buildBody(false));
  }
  if (!res.ok) {
    const detail = ((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message;
    if (res.status === 429) throw new Error("Gemini free-tier limit reached — try again later.");
    throw new Error(`Gemini request failed (${res.status}, ${usedModel})${detail ? `: ${detail.slice(0, 160)}` : ""}`);
  }
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
  if (!text) throw new Error("Model returned no structured output.");
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("Model returned malformed output.");
  }
}

/** Forces Claude to answer through one tool, so output is always structured JSON. */
async function callAnthropic<T>(opts: {
  system: string;
  user: string;
  toolName: string;
  description: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
}): Promise<T> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Server is missing ANTHROPIC_API_KEY.");
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: opts.maxTokens ?? 1024,
      system: opts.system,
      messages: [{ role: "user", content: opts.user }],
      tools: [{ name: opts.toolName, description: opts.description, input_schema: opts.schema }],
      tool_choice: { type: "tool", name: opts.toolName },
    }),
  });
  if (!res.ok) throw new Error(`Anthropic request failed (${res.status})`);
  const data = (await res.json()) as { content?: { type: string; input?: unknown }[] };
  const block = data.content?.find((b) => b.type === "tool_use");
  if (!block?.input) throw new Error("Model returned no structured output.");
  return block.input as T;
}

export interface UsdaFoodRaw {
  fdcId: number;
  description?: string;
  brandOwner?: string;
  brandName?: string;
  dataType?: string;
  foodNutrients?: unknown[];
}

const PRIORITY: Record<string, number> = { Foundation: 0, "SR Legacy": 1, "Survey (FNDDS)": 2, Branded: 3 };

export async function usdaSearch(query: string): Promise<UsdaFoodRaw[]> {
  const key = process.env.USDA_API_KEY;
  if (!key) throw new Error("Server is missing USDA_API_KEY.");
  const url = `https://api.nal.usda.gov/fdc/v1/foods/search?query=${encodeURIComponent(query)}&pageSize=25&api_key=${encodeURIComponent(key)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`USDA search failed (${res.status})`);
  const data = (await res.json()) as { foods?: UsdaFoodRaw[] };
  return [...(data.foods ?? [])].sort((a, b) => (PRIORITY[a.dataType ?? ""] ?? 4) - (PRIORITY[b.dataType ?? ""] ?? 4));
}

export async function usdaFood(fdcId: string): Promise<Response> {
  const key = process.env.USDA_API_KEY;
  if (!key) return json({ error: "Server is missing USDA_API_KEY." }, 500);
  const res = await fetch(`https://api.nal.usda.gov/fdc/v1/food/${encodeURIComponent(fdcId)}?api_key=${encodeURIComponent(key)}`);
  if (!res.ok) return json({ error: `USDA food detail failed (${res.status})` }, res.status === 404 ? 404 : 502);
  return json(await res.json());
}

/** One Open Food Facts product, normalized: macros per 100 g, micros in the app's units (mg / mcg) or null when absent. */
export interface OffProduct {
  code: string;
  name: string;
  brand: string | null;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  servingGrams: number | null;
  servingLabel: string | null;
  micros: Record<string, number | null>;
}

/**
 * OFF `nutriments` name -> [app micronutrient key, multiplier from OFF grams-per-100g to the app's unit].
 * Vitamin A (OFF mixes IU and RAE) and folate DFE (OFF has only plain folate) are deliberately left out:
 * unknown beats a wrong number. Mirrors MICRO_DEFS keys in src/lib/micronutrients.ts.
 */
const OFF_MICROS: [string, string, number][] = [
  ["calcium", "calcium", 1e3], ["iron", "iron", 1e3], ["magnesium", "magnesium", 1e3], ["phosphorus", "phosphorus", 1e3],
  ["potassium", "potassium", 1e3], ["sodium", "sodium", 1e3], ["zinc", "zinc", 1e3], ["copper", "copper", 1e3],
  ["selenium", "selenium", 1e6], ["vitamin-e", "vitaminE", 1e3], ["vitamin-d", "vitaminD", 1e6], ["vitamin-c", "vitaminC", 1e3],
  ["vitamin-b1", "thiamin", 1e3], ["vitamin-b2", "riboflavin", 1e3], ["vitamin-pp", "niacin", 1e3], ["vitamin-b6", "vitaminB6", 1e3],
  ["vitamin-b9", "folateTotal", 1e6], ["vitamin-b12", "vitaminB12", 1e6], ["choline", "choline", 1e3], ["vitamin-k", "vitaminK", 1e6],
];

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** Search Open Food Facts (community data, no key). Drops entries without all four macros or with impossible ones. */
export async function offSearch(query: string): Promise<OffProduct[]> {
  // OFF matches every search word, and its products are rarely tagged raw/cooked, so a strict query often finds nothing:
  // retry once without those words.
  const loose = query.replace(/\b(raw|cooked|boiled|fried|baked|grilled|roasted|steamed)\b/gi, " ").replace(/\s+/g, " ").trim();
  const products = await offSearchOnce(query);
  if (products.length === 0 && loose && loose.toLowerCase() !== query.toLowerCase()) return offSearchOnce(loose);
  return products;
}

async function offSearchOnce(query: string): Promise<OffProduct[]> {
  const url =
    `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(query)}&search_simple=1&action=process&json=1` +
    `&page_size=25&sort_by=unique_scans_n&fields=code,product_name,brands,nutriments,serving_quantity,serving_size`;
  // OFF's search endpoint is flaky (sometimes an HTML error page): one retry, then a clear error.
  let data: { products?: Record<string, unknown>[] } | null = null;
  for (let attempt = 0; attempt < 2 && !data; attempt++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "FitnessDashboard/1.0" }, signal: AbortSignal.timeout(15_000) });
      if (res.ok) data = (await res.json()) as { products?: Record<string, unknown>[] };
    } catch {
      // timeout or non-JSON body: retry
    }
    if (!data && attempt === 0) await new Promise((r) => setTimeout(r, 700));
  }
  if (!data) throw new Error("Open Food Facts didn't respond — try again in a moment.");
  const out: OffProduct[] = [];
  for (const p of data.products ?? []) {
    const n = (p.nutriments ?? {}) as Record<string, unknown>;
    const protein = num(n["proteins_100g"]);
    const carbs = num(n["carbohydrates_100g"]);
    const fat = num(n["fat_100g"]);
    const calories = num(n["energy-kcal_100g"]);
    const name = typeof p.product_name === "string" ? p.product_name.trim() : "";
    if (!name || protein === null || carbs === null || fat === null || calories === null) continue;
    // Community entries are sometimes typo'd: a food can't hold >100 g of macros per 100 g or >900 kcal per 100 g.
    if (protein + carbs + fat > 100.5 || calories > 900) continue;
    const micros: Record<string, number | null> = {};
    for (const [offKey, key, mult] of OFF_MICROS) {
      const v = num(n[`${offKey}_100g`]);
      micros[key] = v === null ? null : Math.round(v * mult * 1000) / 1000;
    }
    const sg = typeof p.serving_quantity === "number" ? p.serving_quantity : parseFloat(String(p.serving_quantity ?? ""));
    out.push({
      code: String(p.code ?? name),
      name,
      brand: typeof p.brands === "string" && p.brands.trim() ? p.brands.split(",")[0].trim() : null,
      protein, calories, carbs, fat,
      servingGrams: Number.isFinite(sg) && sg > 0 ? sg : null,
      servingLabel: typeof p.serving_size === "string" && p.serving_size.trim() ? p.serving_size.trim() : null,
      micros,
    });
  }
  return out;
}
