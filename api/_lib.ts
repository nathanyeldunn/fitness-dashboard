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
