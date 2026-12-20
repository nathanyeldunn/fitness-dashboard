import { callTool, guard, json, readBody } from "./_lib.js";

/** Per-serving values transcribed from a photo of a Nutrition Facts panel. */
export interface LabelFood {
  name: string | null;
  servingLabel: string;
  servingGrams: number | null;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  micros: Record<string, number>;
  /** Set when the printed calories don't match the macros, so the user double-checks the numbers. */
  warning: string | null;
}

const SYSTEM = `You transcribe a photographed Nutrition Facts label. You are an OCR step, not a nutritionist.
Rules:
- Copy ONLY numbers that are printed on the label, for ONE serving (the "Amount per serving" column, never "per container" or "% Daily Value").
- If a value is not printed, cut off, blurry or you are not sure of it, return null. NEVER estimate, infer, calculate or fill in a number from your own knowledge of the food.
- If the image is not a Nutrition Facts label, set is_label to false and every number to null.
- serving_label: the serving size text as printed (e.g. "2/3 cup (55g)"). serving_grams: the gram weight in that text, else null.
- Units: sodium, potassium, calcium, iron, vitamin C in mg; vitamin D in mcg. Convert only if the label prints a different unit for the same nutrient.
- product_name: only if the product name is visible in the image, else null.`;

const n = { type: ["number", "null"] };
const SCHEMA = {
  type: "object",
  properties: {
    is_label: { type: "boolean" },
    product_name: { type: ["string", "null"] },
    serving_label: { type: ["string", "null"] },
    serving_grams: n,
    calories: n, protein_g: n, carbs_g: n, fat_g: n,
    sodium_mg: n, potassium_mg: n, calcium_mg: n, iron_mg: n, vitamin_c_mg: n, vitamin_d_mcg: n,
  },
  required: ["is_label", "product_name", "serving_label", "serving_grams", "calories", "protein_g", "carbs_g", "fat_g", "sodium_mg", "potassium_mg", "calcium_mg", "iron_mg", "vitamin_c_mg", "vitamin_d_mcg"],
};

const MICRO_FIELDS: [string, string][] = [
  ["sodium_mg", "sodium"], ["potassium_mg", "potassium"], ["calcium_mg", "calcium"], ["iron_mg", "iron"], ["vitamin_c_mg", "vitaminC"], ["vitamin_d_mcg", "vitaminD"],
];

const inRange = (v: unknown, max: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max;

/** The model's reading, or null unless it is a label with all four macros present and plausible. */
export function readLabel(raw: unknown): LabelFood | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || r.is_label !== true) return null;
  const { calories, protein_g: protein, carbs_g: carbs, fat_g: fat } = r;
  if (!inRange(calories, 5000) || !inRange(protein, 500) || !inRange(carbs, 1000) || !inRange(fat, 500)) return null;
  const micros: Record<string, number> = {};
  for (const [field, key] of MICRO_FIELDS) if (inRange(r[field], 100_000)) micros[key] = r[field] as number;
  const implied = 4 * protein + 4 * carbs + 9 * fat;
  // Labels round and fiber/alcohol shift the sum, so only a large gap is worth flagging.
  const off = Math.abs(implied - calories) > Math.max(40, calories * 0.25);
  return {
    name: typeof r.product_name === "string" && r.product_name.trim() ? r.product_name.trim() : null,
    servingLabel: typeof r.serving_label === "string" && r.serving_label.trim() ? r.serving_label.trim() : "serving",
    servingGrams: inRange(r.serving_grams, 5000) && r.serving_grams > 0 ? r.serving_grams : null,
    calories, protein, carbs, fat, micros,
    warning: off ? `The calories (${calories}) don't match the macros (about ${Math.round(implied)} kcal) — check the numbers against the label.` : null,
  };
}

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(request: Request): Promise<Response> {
  const denied = guard(request);
  if (denied) return denied;
  const body = await readBody<{ image?: string; mediaType?: string }>(request);
  const image = body?.image;
  if (!image || typeof image !== "string" || !/^[A-Za-z0-9+/=]+$/.test(image)) return json({ error: "Provide a base64 image." }, 400);
  if (image.length > 4_000_000) return json({ error: "That photo is too large — try again." }, 413);
  const mediaType = body?.mediaType && TYPES.has(body.mediaType) ? body.mediaType : "image/jpeg";
  try {
    const out = await callTool<unknown>({
      system: SYSTEM,
      user: "Transcribe this Nutrition Facts label.",
      toolName: "record_label",
      description: "Record the printed per-serving values from the label.",
      schema: SCHEMA,
      maxTokens: 700,
      images: [{ mediaType, data: image }],
    });
    const food = readLabel(out);
    if (!food) return json({ food: null });
    return json({ food });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "Label read failed." }, 502);
  }
}
