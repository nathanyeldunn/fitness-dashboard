import { guard, json, MODEL, readBody } from "./_lib.js";

/**
 * Published nutrition for a restaurant or brand item, found by Claude with web search.
 * The numbers are only accepted with a source page that the search actually returned.
 */

const MICROS = { sodium: "mg", potassium: "mg", calcium: "mg", iron: "mg", vitaminC: "mg", vitaminD: "mcg" } as const;

export interface WebFood {
  name: string;
  brand: string | null;
  servingLabel: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  sourceUrl: string;
  micros: Record<string, number>;
}

const amount = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;

/** The model's answer, or null if anything is missing, implausible, or cites a page the search didn't return. */
export function readWebFood(input: unknown, searched: ReadonlySet<string>): WebFood | null {
  const r = input as Record<string, unknown> | null;
  if (!r || r.found !== true) return null;
  const { name, source_url: url, protein, calories, carbs, fat } = r;
  if (typeof name !== "string" || !name.trim() || typeof url !== "string" || !searched.has(url)) return null;
  if (!amount(calories, 5000) || !amount(protein, 500) || !amount(carbs, 1000) || !amount(fat, 500)) return null;
  const micros: Record<string, number> = {};
  for (const key of Object.keys(MICROS)) if (amount(r[key], 100_000)) micros[key] = r[key] as number;
  return {
    name: name.trim(),
    brand: typeof r.brand === "string" && r.brand.trim() ? r.brand.trim() : null,
    servingLabel: typeof r.serving_label === "string" && r.serving_label.trim() ? r.serving_label.trim() : "serving",
    protein,
    calories,
    carbs,
    fat,
    sourceUrl: url,
    micros,
  };
}

const RECORD = {
  name: "record_food",
  description: "Record the published nutrition for one serving. Call exactly once, after searching.",
  input_schema: {
    type: "object",
    properties: {
      found: { type: "boolean", description: "False if no page publishes these numbers for this item." },
      name: { type: "string" },
      brand: { type: ["string", "null"] },
      serving_label: { type: "string", description: "What one serving is, e.g. 'sandwich' or '12 fl oz can'." },
      calories: { type: "number" },
      protein: { type: "number", description: "grams" },
      carbs: { type: "number", description: "grams" },
      fat: { type: "number", description: "grams" },
      source_url: { type: "string", description: "The exact URL of the search result the numbers came from." },
      ...Object.fromEntries(Object.entries(MICROS).map(([k, unit]) => [k, { type: "number", description: `${unit}, only if the page lists it` }])),
    },
    required: ["found"],
  },
};

const SYSTEM = `Find the published nutrition facts for the food the user ate, using web search. Prefer the restaurant's or brand's own site; otherwise a well-known nutrition database.
Copy numbers exactly as published for one standard serving. Never estimate, average or fill in from memory: if no search result shows the numbers for this item, call record_food with found=false.
Always finish by calling record_food.`;

interface Block {
  type: string;
  name?: string;
  input?: unknown;
  content?: unknown;
}

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ query?: string; original?: string }>(request);
  const query = body?.query?.trim();
  if (!query || query.length > 200) return json({ error: "Provide a query." }, 400);
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return json({ error: "Web search needs ANTHROPIC_API_KEY on the server." }, 500);

  const messages: { role: string; content: unknown }[] = [
    { role: "user", content: `Food: "${query}"\nThe user wrote: "${body?.original ?? query}"` },
  ];
  const searched = new Set<string>();
  const deadline = AbortSignal.timeout(50_000);
  try {
    // A long search can pause the turn; it is resumed by sending the reply back.
    for (let turn = 0; turn < 3; turn++) {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 4000,
          output_config: { effort: "low" },
          system: SYSTEM,
          messages,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 3 }, RECORD],
        }),
        signal: deadline,
      });
      if (!res.ok) return json({ error: `Web search failed (${res.status})` }, 502);
      const data = (await res.json()) as { content?: Block[]; stop_reason?: string };
      const content = data.content ?? [];
      for (const block of content) {
        if (block.type !== "web_search_tool_result" || !Array.isArray(block.content)) continue;
        for (const r of block.content as { url?: string }[]) if (r.url) searched.add(r.url);
      }
      const answer = content.find((b) => b.type === "tool_use" && b.name === RECORD.name);
      if (answer) return json({ food: readWebFood(answer.input, searched) });
      if (data.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content });
    }
    return json({ food: null });
  } catch {
    return json({ error: "Web search took too long or couldn't be reached." }, 502);
  }
}
