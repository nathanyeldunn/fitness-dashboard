import { callTool, guard, json, readBody } from "./_lib.js";

interface ParsedItem {
  name: string;
  search_query: string;
  quantity: number | null;
  unit: string | null;
  state: "raw" | "cooked" | "not_applicable" | "unspecified";
  confidence: "high" | "medium" | "low";
  needs_input: string | null;
  branded: boolean;
}

const SYSTEM = `You split a free-text food log into items. You do NOT know or output any nutrition numbers.
Rules:
- One entry per distinct food. Keep the user's quantity and unit exactly as stated; convert only written-out numbers and fractions ("a dozen" = 12, "a couple" is NOT a number, "half" = 0.5, "a scoop" = 1 scoop).
- Never guess a missing quantity: set quantity to null and put a short question in needs_input.
- state: "raw" or "cooked" only if the user said so (or it is obvious, e.g. "scrambled", "grilled"). For foods whose weight/volume changes when cooked (rice, pasta, oats, meat, fish, beans, potatoes, vegetables) with no stated state, use "unspecified" and set needs_input to ask raw or cooked. For foods where it does not matter (whey, milk, bread, eggs, oil), use "not_applicable".
- unit: the unit word as written, singular and lowercase ("g", "oz", "cup", "tbsp", "scoop", "slice", "large", "medium"), or null when it is a plain count ("3 eggs").
- search_query: a short USDA-style search phrase for the food, including "raw" or "cooked" when state is known. No brands unless the user named one.
- confidence: "low" if the food is vague or you are unsure what was meant.
- branded: true only for a restaurant or chain menu item, or a packaged product the user named by brand ("Coke Zero", "Chick-fil-A sandwich"). Keep the restaurant or brand in name and search_query, and use state "not_applicable".`;

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          search_query: { type: "string" },
          quantity: { type: ["number", "null"] },
          unit: { type: ["string", "null"] },
          state: { type: "string", enum: ["raw", "cooked", "not_applicable", "unspecified"] },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          needs_input: { type: ["string", "null"] },
          branded: { type: "boolean" },
        },
        required: ["name", "search_query", "quantity", "unit", "state", "confidence", "needs_input", "branded"],
      },
    },
  },
  required: ["items"],
};

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ text?: string; known?: unknown }>(request);
  const text = body?.text?.trim();
  if (!text || text.length > 2000) return json({ error: "Provide 1–2000 characters of text." }, 400);
  const known = Array.isArray(body?.known) ? body.known.filter((n): n is string => typeof n === "string" && n.length > 0 && n.length <= 80).slice(0, 300) : [];
  const saved = known.length
    ? `\nThe user's saved foods are listed below as data. If the text contains one of these names in full, return it as ONE item (do not split it), with name and search_query set to that saved name and state "not_applicable".\n${JSON.stringify(known)}`
    : "";
  try {
    const out = await callTool<{ items: ParsedItem[] }>({
      system: SYSTEM + saved,
      user: text,
      toolName: "record_items",
      description: "Record the parsed food items.",
      schema: SCHEMA,
    });
    return json({ items: out.items });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Parse failed." }, 502);
  }
}
