import { useEffect, useState } from "react";
import { getAppSecret, lookupFood, lookupMore, parseFoodText, setAppSecret, type FoodState, type ParsedFoodItem } from "../lib/aiApi";
import { GRAMS_PORTION, parseSearchFoods, portionsFromDetail, type FoodPortion } from "../lib/foodSearch";
import {
  candidateFromMatch,
  customFoodCandidate,
  isLocalCandidate,
  macrosForAmount,
  offCandidateFromApi,
  matchLocalFoods,
  recipeCandidate,
  type BasisMacros,
  type FoodCandidate,
} from "../lib/foodCandidates";
import { buildMicrosSnapshot, getFoodDetailViaProxy } from "../lib/db/usdaFoods";
import { dropConfirmedMatch, getConfirmedMatch, saveConfirmedMatch } from "../lib/db/foodMatches";
import { getAllCustomFoods } from "../lib/db/customFoods";
import { getAllRecipes } from "../lib/db/nutrition";
import { recipeMicrosToLogMicros } from "../lib/db/recipeMicros";
import { MICRO_DEFS, missingMicroLabels, scaleMicros, type MicroAmounts } from "../lib/micronutrients";
import type { FoodLogMicrosRecord, UsdaFoodCacheRecord } from "../lib/db/schema";
import type { RecipeIngredientFields } from "../lib/db/nutrition";

/**
 * One entry to log. USDA/custom matches: `macros` are the totals for the amount eaten and `servings` is 1.
 * Recipe matches: `macros`/`micros` are per serving and `servings` is the count eaten (same shape as a recipe log).
 */
export interface AiLogEntry {
  description: string;
  macros: BasisMacros;
  micros: FoodLogMicrosRecord | null;
  recipeId: string | null;
  servings: number;
  /** The same match shaped as a recipe ingredient (USDA / manual-from-custom / sub-recipe), for the recipe builder. */
  ingredient: RecipeIngredientFields;
}

interface Props {
  confirmLabel: string;
  placeholder?: string;
  /** Recipe being edited; never offered as a match for itself. */
  excludeRecipeId?: string | null;
  onLog: (entry: AiLogEntry) => void | Promise<void>;
  onDone: () => void;
}

/** Where the offered matches came from: a remembered confirmation, the user's own foods/recipes, or a fresh USDA search. */
type Origin = "cache" | "local" | "usda" | "off";

interface ReviewItem {
  key: number;
  parsed: ParsedFoodItem;
  state: FoodState;
  status: "loading" | "ready" | "nomatch" | "error";
  error?: string;
  candidates: FoodCandidate[];
  selected: number;
  origin: Origin;
  /** Normalized-by-saving search phrase this lookup used (includes raw/cooked); the match cache key. */
  lookupQuery: string;
  detail: UsdaFoodCacheRecord | null;
  portions: FoodPortion[];
  unitLabel: string;
  /** Unit was inferred (e.g. "3 eggs" -> "1 large"); the user should glance at it. */
  assumedUnit: boolean;
  /** No unit could be matched to a gram weight — save stays blocked until the user picks one. */
  unitUnresolved: boolean;
  /** Result of the last manual source switch that found nothing (the previous matches stay in place). */
  lookupNote: string | null;
  /** Extra explanation shown under the amount (e.g. a weight was said but the food is logged by serving). */
  note: string | null;
  quantity: string;
}

const WEIGHT_PORTIONS: FoodPortion[] = [
  { label: "Ounces", gramsPerUnit: 28.3495 },
  { label: "Pounds", gramsPerUnit: 453.592 },
];
const WEIGHT_ALIASES: Record<string, string> = {
  g: "Grams", gram: "Grams", grams: "Grams", oz: "Ounces", ounce: "Ounces", ounces: "Ounces",
  lb: "Pounds", lbs: "Pounds", pound: "Pounds", pounds: "Pounds",
};
/** Spoken/parsed volume unit -> substrings that identify a matching portion label (Cups, Tablespoons, Teaspoons, Fluid ounces, milliliters, or a native label). */
const UNIT_WORDS: Record<string, string[]> = {
  cup: ["cup"],
  tbsp: ["tbsp", "tablespoon"], tbs: ["tbsp", "tablespoon"], tablespoon: ["tbsp", "tablespoon"],
  tsp: ["tsp", "teaspoon"], teaspoon: ["tsp", "teaspoon"],
  "fl oz": ["fluid ounce", "fl oz"], floz: ["fluid ounce", "fl oz"], "fluid ounce": ["fluid ounce", "fl oz"],
  ml: ["milliliter", "ml"], milliliter: ["milliliter", "ml"], millilitre: ["milliliter", "ml"],
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Lowercase, drop periods, collapse spaces ("Fl. Oz." -> "fl oz"). */
function normalizeUnit(unit: string | null): string {
  return (unit ?? "").toLowerCase().replace(/\./g, "").replace(/\s+/g, " ").trim();
}

/** Looks the unit up as written, then with a plural "s" removed ("tablespoons" -> "tablespoon", "fl ozs" -> "fl oz"). */
function volumeWords(u: string): string[] | undefined {
  return UNIT_WORDS[u] ?? (u.endsWith("s") ? UNIT_WORDS[u.slice(0, -1)] : undefined);
}

const COUNT_WORDS = new Set(["", "each", "whole", "piece", "item", "unit", "serving"]);

function resolveUnit(
  unit: string | null,
  foodName: string,
  portions: FoodPortion[],
): { label: string; assumed: boolean; unresolved: boolean } {
  const u = normalizeUnit(unit);
  // The model sometimes returns the food itself as the unit ("3 eggs" -> unit "egg"); that is a plain count.
  const stem = u.replace(/e?s$/, "");
  const isCount = COUNT_WORDS.has(u) || (stem.length > 2 && foodName.toLowerCase().includes(stem));
  const weight = WEIGHT_ALIASES[u];
  if (weight) return { label: weight, assumed: false, unresolved: false };
  const measured = portions.filter((p) => p !== GRAMS_PORTION && !WEIGHT_PORTIONS.includes(p));
  const words = isCount ? [] : (volumeWords(u) ?? [u]);
  if (words.length) {
    const hit = measured.find((p) => words.some((w) => p.label.toLowerCase().includes(w)));
    if (hit) return { label: hit.label, assumed: false, unresolved: false };
  }
  // A plain count ("3 eggs") maps to the food's first measured portion, flagged as assumed.
  if (!words.length && measured.length) return { label: measured[0].label, assumed: true, unresolved: false };
  return { label: GRAMS_PORTION.label, assumed: false, unresolved: true };
}

/** Grams for gram-convertible foods, number of servings for serving-only foods (their one unit has gramsPerUnit 1). */
function amountOf(item: ReviewItem): number | null {
  const q = parseFloat(item.quantity);
  const portion = item.portions.find((p) => p.label === item.unitLabel);
  return Number.isFinite(q) && q > 0 && portion ? q * portion.gramsPerUnit : null;
}

function isServingOnly(c: FoodCandidate | undefined): boolean {
  return !!c && isLocalCandidate(c) && c.servingOnly;
}

function macrosOf(item: ReviewItem, amount: number): BasisMacros | null {
  const c = item.candidates[item.selected];
  return c ? macrosForAmount(c, amount) : null;
}

function sourceLabel(item: ReviewItem): string {
  const c = item.candidates[item.selected];
  if (!c) return "";
  const kind =
    c.source === "custom" ? "your custom food"
    : c.source === "recipe" ? "your saved recipe"
    : c.source === "off" ? "Open Food Facts (community-contributed data)"
    : "USDA FoodData Central";
  return item.origin === "cache" ? `Source: remembered match — ${kind}` : `Source: ${kind}`;
}

function candidateOptionText(c: FoodCandidate): string {
  if (isLocalCandidate(c)) return `${c.description} · ${c.source === "custom" ? "Custom food" : "Recipe"}`;
  const micros = c.microTotal > 0 ? ` — ${c.microCount} of ${c.microTotal} micros` : "";
  return `${c.description}${c.brand ? ` · ${c.brand}` : ""}${micros}`;
}

function blockReason(item: ReviewItem): string | null {
  if (item.status === "loading") return "Looking up…";
  if (item.status === "error") return item.error ?? "Lookup failed.";
  if (item.status === "nomatch") return "No match — try rewording.";
  if (item.state === "unspecified") return "Choose raw or cooked.";
  if (item.unitUnresolved) return `Pick a unit — no gram weight found for "${item.parsed.unit ?? "that amount"}".`;
  if (amountOf(item) === null) return "Enter an amount.";
  return null;
}

function buildEntry(item: ReviewItem, amount: number): AiLogEntry | null {
  const c = item.candidates[item.selected];
  const q = parseFloat(item.quantity);
  const portion = item.portions.find((p) => p.label === item.unitLabel);
  if (!c || !portion) return null;
  if (c.source === "recipe") {
    const perServing = macrosForAmount(c, 1);
    return {
      description: c.description,
      macros: perServing,
      micros: c.recipeMicros ? recipeMicrosToLogMicros(c.recipeMicros) : null,
      recipeId: c.id,
      servings: amount,
      ingredient: {
        source: "recipe", description: c.description, subRecipeId: c.id, servings: amount,
        proteinPerServing: perServing.protein, caloriesPerServing: perServing.calories,
        carbsPerServing: perServing.carbs, fatPerServing: perServing.fat,
        ...(c.recipeMicros ? { micros: c.recipeMicros.values } : {}),
      },
    };
  }
  const macros = macrosForAmount(c, amount);
  if (c.source === "off") {
    const values = scaleMicros(c.microsPer100g, amount);
    const amountMicros: MicroAmounts = {};
    for (const def of MICRO_DEFS) {
      const v = values[def.key];
      if (v !== null) amountMicros[def.key] = v;
    }
    return {
      description: c.brand ? `${c.description} (${c.brand})` : c.description,
      macros,
      micros: { fdcId: null, dataType: "Open Food Facts", gramsEaten: amount, basisAmountG: 100, incomplete: false, values },
      recipeId: null,
      servings: 1,
      // No FDC record to re-read later, so as a recipe ingredient it is stored like a manual one, with its micros as typed amounts.
      ingredient: {
        source: "manual", description: c.description, amountLabel: /^\d/.test(item.unitLabel) ? `${q} × ${item.unitLabel}` : `${q} ${item.unitLabel}`,
        protein: macros.protein, calories: macros.calories, carbs: macros.carbs, fat: macros.fat,
        ...(Object.keys(amountMicros).length > 0 ? { micros: amountMicros } : {}),
      },
    };
  }
  if (isLocalCandidate(c)) {
    return {
      description: c.description, macros, micros: null, recipeId: null, servings: 1,
      ingredient: {
        source: "manual", description: c.description, amountLabel: /^\d/.test(item.unitLabel) ? `${q} × ${item.unitLabel}` : `${q} ${item.unitLabel}`,
        protein: macros.protein, calories: macros.calories, carbs: macros.carbs, fat: macros.fat,
      },
    };
  }
  return {
    description: c.description,
    macros,
    micros: item.detail ? buildMicrosSnapshot(item.detail, amount) : null,
    recipeId: null,
    servings: 1,
    ingredient: {
      source: "usda", description: c.description, fdcId: c.id, quantity: q, unitLabel: item.unitLabel,
      gramsPerUnit: portion.gramsPerUnit, proteinPer100g: c.proteinPer100g, caloriesPer100g: c.caloriesPer100g,
      carbsPer100g: c.carbsPer100g, fatPer100g: c.fatPer100g,
    },
  };
}

export function AiFoodLog({ confirmLabel, placeholder, excludeRecipeId = null, onLog, onDone }: Props) {
  const [secret, setSecret] = useState<string | null>(getAppSecret());
  const [secretInput, setSecretInput] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const [text, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  function patch(key: number, change: Partial<ReviewItem>) {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...change } : i)));
  }

  /** Loads a candidate's units and resolves the parsed unit against them. */
  async function applyCandidate(item: ReviewItem, selected: number, candidates: FoodCandidate[], origin: Origin) {
    const c = candidates[selected];
    if (c.source === "off") {
      const label = c.servingLabel ?? "1 serving";
      const portions = [GRAMS_PORTION, ...(c.servingGrams ? [{ label, gramsPerUnit: c.servingGrams }] : []), ...WEIGHT_PORTIONS];
      const unit = resolveUnit(item.parsed.unit, item.parsed.name, portions);
      patch(item.key, {
        status: "ready", candidates, selected, origin, detail: null, portions, note: null,
        unitLabel: unit.label, assumedUnit: unit.assumed, unitUnresolved: unit.unresolved,
      });
      return;
    }
    if (isLocalCandidate(c)) {
      const base = { status: "ready" as const, candidates, selected, origin, detail: null };
      if (c.servingOnly) {
        // Logged by count only. A weight/volume the user said can't be converted, so ask for servings instead of guessing.
        const u = normalizeUnit(item.parsed.unit);
        const measuredUnit = !!WEIGHT_ALIASES[u] || !!volumeWords(u);
        patch(item.key, {
          ...base, portions: c.portions, unitLabel: c.portions[0].label, assumedUnit: false, unitUnresolved: false,
          ...(measuredUnit
            ? { quantity: "", note: `"${c.description}" has no gram weight, so it's logged by serving — enter how many servings.` }
            : { note: null }),
        });
        return;
      }
      const portions = [...c.portions, ...WEIGHT_PORTIONS];
      const unit = resolveUnit(item.parsed.unit, item.parsed.name, portions);
      patch(item.key, { ...base, portions, unitLabel: unit.label, assumedUnit: unit.assumed, unitUnresolved: unit.unresolved, note: null });
      return;
    }
    try {
      const detail = await getFoodDetailViaProxy(c.id);
      const portions = [...portionsFromDetail(detail), ...WEIGHT_PORTIONS];
      const unit = resolveUnit(item.parsed.unit, item.parsed.name, portions);
      patch(item.key, {
        status: "ready", candidates, selected, origin, detail, portions, note: null,
        unitLabel: unit.label, assumedUnit: unit.assumed, unitUnresolved: unit.unresolved,
      });
    } catch {
      // No serving-size data for this entry: fall back to grams only, user picks a unit/amount.
      patch(item.key, {
        status: "ready", candidates, selected, origin, detail: null, portions: [GRAMS_PORTION, ...WEIGHT_PORTIONS], note: null,
        unitLabel: GRAMS_PORTION.label, assumedUnit: false, unitUnresolved: true,
      });
    }
  }

  /**
   * Priority: (1) remembered match, (2) custom foods, (3) saved recipes, (4) USDA via the proxy.
   * `skipLocal` jumps straight to USDA (the "Search USDA instead" button).
   */
  async function runLookup(item: ReviewItem, state: FoodState, mode: "auto" | "usda" | "off" = "auto") {
    const base = item.parsed.search_query;
    const query = state === "raw" || state === "cooked" ? (base.toLowerCase().includes(state) ? base : `${base} ${state}`) : base;
    // A manual source switch must never leave the item empty: if it finds nothing (or fails), put the previous matches back.
    const manual = mode !== "auto" && item.candidates.length > 0;
    const keepPrevious = (why: string) => {
      const { candidates, selected, origin, detail, portions, unitLabel, assumedUnit, unitUnresolved, note, quantity } = item;
      patch(item.key, { status: "ready", candidates, selected, origin, detail, portions, unitLabel, assumedUnit, unitUnresolved, note, quantity, lookupQuery: item.lookupQuery, lookupNote: why });
    };
    const sourceName = mode === "off" ? "Open Food Facts" : "USDA";
    patch(item.key, { status: "loading", state, lookupQuery: query, lookupNote: null });
    try {
      if (mode === "auto") {
        const [customs, allRecipes] = await Promise.all([getAllCustomFoods(), getAllRecipes()]);
        const recipes = allRecipes.filter((r) => r.id !== excludeRecipeId);
        const remembered = await getConfirmedMatch(query);
        if (remembered) {
          // Own foods/recipes resolve live by id; if one was deleted the stale memory is dropped and we fall through.
          const customHit = customs.find((f) => f.id === remembered.refId);
          const recipeHit = recipes.find((r) => r.id === remembered.refId);
          const live =
            remembered.source === "custom" ? (customHit ? customFoodCandidate(customHit) : null)
            : remembered.source === "recipe" ? (recipeHit ? recipeCandidate(recipeHit) : null)
            : candidateFromMatch(remembered);
          if (live) return await applyCandidate(item, 0, [live], "cache");
          await dropConfirmedMatch(query);
        }
        const local = matchLocalFoods([query, item.parsed.name], customs, recipes);
        if (local.length > 0) return await applyCandidate(item, 0, local, "local");
      }
      const original = `${item.parsed.quantity ?? ""} ${item.parsed.unit ?? ""} ${item.parsed.name}`.trim();
      if (mode !== "off") {
        const { foods, pickedFdcId } = await lookupFood(query, original);
        const candidates = parseSearchFoods(foods);
        if (candidates.length > 0) {
          const picked = candidates.findIndex((c) => c.id === String(pickedFdcId));
          return await applyCandidate(item, picked >= 0 ? picked : 0, candidates, "usda");
        }
        // USDA had nothing usable: on an automatic lookup, fall back to Open Food Facts; otherwise just say so.
        if (mode === "usda") return manual ? keepPrevious("USDA had no match — keeping your current choice.") : patch(item.key, { status: "nomatch", candidates: [] });
      }
      const { products, pickedCode } = await lookupMore(query, original);
      const offCandidates = products.map(offCandidateFromApi);
      if (offCandidates.length === 0) {
        return manual ? keepPrevious("Open Food Facts had no match — keeping your current choice.") : patch(item.key, { status: "nomatch", candidates: [] });
      }
      const pickedOff = offCandidates.findIndex((c) => c.id === pickedCode);
      await applyCandidate(item, pickedOff >= 0 ? pickedOff : 0, offCandidates, "off");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Lookup failed.";
      if (manual) keepPrevious(`${sourceName} search failed (${msg}) — keeping your current choice.`);
      else patch(item.key, { status: "error", error: msg });
    }
  }

  async function handleParse() {
    setParsing(true);
    setError(null);
    setItems([]);
    try {
      const parsed = await parseFoodText(text);
      const fresh: ReviewItem[] = parsed.map((p, i) => ({
        key: i, parsed: p, state: p.state, status: "loading", candidates: [], selected: 0, origin: "usda", lookupQuery: p.search_query,
        detail: null, portions: [GRAMS_PORTION], unitLabel: GRAMS_PORTION.label, assumedUnit: false, unitUnresolved: false, note: null, lookupNote: null,
        quantity: p.quantity !== null ? String(p.quantity) : "",
      }));
      setItems(fresh);
      if (fresh.length === 0) setError("Nothing recognized as food in that text.");
      // An "unspecified" raw/cooked item waits for the user instead of being guessed.
      fresh.forEach((it) => {
        if (it.state === "unspecified") patch(it.key, { status: "nomatch", candidates: [] });
        else void runLookup(it, it.state);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Parse failed.");
    } finally {
      setParsing(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      for (const item of items) {
        const amount = amountOf(item);
        const entry = amount !== null ? buildEntry(item, amount) : null;
        if (!entry) continue;
        await onLog(entry);
        // Remember what the user confirmed (including a changed dropdown choice) for this phrase. A cache failure must never lose the log.
        const c = item.candidates[item.selected];
        try {
          await saveConfirmedMatch(item.lookupQuery, {
            source: c.source, refId: c.id, description: c.description, brand: c.brand,
            ...(!isLocalCandidate(c)
              ? { per100g: { protein: c.proteinPer100g, calories: c.caloriesPer100g, carbs: c.carbsPer100g, fat: c.fatPer100g } }
              : {}),
            ...(c.source === "off" ? { off: { servingGrams: c.servingGrams, servingLabel: c.servingLabel, micros: c.microsPer100g } } : {}),
          });
        } catch {
          // ignore
        }
      }
      setItems([]);
      setText("");
      onDone();
    } finally {
      setSaving(false);
    }
  }

  if (!online) return <p className="muted">Describe-a-meal needs an internet connection — you're offline right now.</p>;

  if (!secret) {
    return (
      <div className="food-search__key-input">
        <input type="password" placeholder="App secret" value={secretInput} onChange={(e) => setSecretInput(e.target.value)} />
        <button
          type="button"
          onClick={() => {
            const v = secretInput.trim();
            if (!v) return;
            setAppSecret(v);
            setSecret(v);
            setSecretInput("");
          }}
        >
          Save
        </button>
      </div>
    );
  }

  const blocked = items.length === 0 || items.some((i) => blockReason(i) !== null);

  return (
    <div className="food-search">
      <textarea
        rows={3}
        placeholder={placeholder ?? "e.g. 3 eggs, 1.5 cups cooked rice, a scoop of whey"}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="food-search__actions">
        <button type="button" className="primary" disabled={!text.trim() || parsing} onClick={() => void handleParse()}>
          {parsing ? "Reading…" : "Look up"}
        </button>
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setAppSecret(null);
            setSecret(null);
          }}
        >
          Change secret
        </button>
      </div>
      {error && <p className="error">{error}</p>}

      {items.map((item) => {
        const amount = amountOf(item);
        const macros = amount !== null ? macrosOf(item, amount) : null;
        const reason = blockReason(item);
        const lowConfidence = item.parsed.confidence !== "high";
        const chosen = item.candidates[item.selected];
        const servingOnly = isServingOnly(chosen);
        const missing =
          chosen?.source === "usda" && item.detail ? missingMicroLabels(item.detail.nutrientsPer100g)
          : chosen?.source === "off" ? chosen.microsMissing
          : [];
        return (
          <div key={item.key} className="food-search__confirm">
            <p>
              <strong>{item.parsed.name}</strong>
              {lowConfidence && <span className="food-search__flag"> Low confidence — check the match</span>}
            </p>
            {item.parsed.needs_input && reason && <p className="food-search__flag food-search__flag--block">{item.parsed.needs_input}</p>}
            {item.state === "unspecified" && (
              <div className="food-search__actions">
                <button type="button" onClick={() => void runLookup(item, "raw")}>Raw</button>
                <button type="button" onClick={() => void runLookup(item, "cooked")}>Cooked</button>
              </div>
            )}
            {item.candidates.length > 0 && (
              <>
                <select
                  value={item.selected}
                  onChange={(e) => {
                    patch(item.key, { status: "loading" });
                    void applyCandidate(item, Number(e.target.value), item.candidates, item.origin);
                  }}
                >
                  {item.candidates.map((c, i) => (
                    <option key={`${c.source}:${c.id}`} value={i}>
                      {candidateOptionText(c)}
                    </option>
                  ))}
                </select>
                <p className="muted">
                  {sourceLabel(item)}
                  {item.origin !== "usda" && (
                    <>
                      {" · "}
                      <button type="button" className="link-button" onClick={() => void runLookup(item, item.state, "usda")}>
                        Search USDA instead
                      </button>
                    </>
                  )}
                  {item.origin !== "off" && (
                    <>
                      {" · "}
                      <button type="button" className="link-button" onClick={() => void runLookup(item, item.state, "off")}>
                        Search Open Food Facts
                      </button>
                    </>
                  )}
                </p>
                <div className="food-search__unit-row">
                  <label className="calendar-view__field">
                    {servingOnly ? "Servings" : "Amount"}
                    <input
                      type="number" inputMode="decimal" min="0" step="any" value={item.quantity}
                      onChange={(e) => patch(item.key, { quantity: e.target.value, assumedUnit: false, note: null })}
                    />
                  </label>
                  {!servingOnly && (
                    <label className="calendar-view__field">
                      Unit
                      <select
                        value={item.unitUnresolved ? "" : item.unitLabel}
                        onChange={(e) => patch(item.key, { unitLabel: e.target.value, assumedUnit: false, unitUnresolved: false })}
                      >
                        {item.unitUnresolved && (
                          <option value="" disabled>
                            Select a unit…
                          </option>
                        )}
                        {item.portions.map((p) => (
                          <option key={p.label} value={p.label}>{p.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {item.lookupNote && <p className="food-search__flag">{item.lookupNote}</p>}
                {item.note && <p className="food-search__flag">{item.note}</p>}
                {item.assumedUnit && <p className="food-search__flag">Unit assumed — confirm it's right.</p>}
                {amount !== null && !servingOnly && <p className="muted">≈ {round1(amount)}g</p>}
                {missing.length > 0 && (
                  <p className="food-search__flag">
                    Incomplete micronutrient data — no value for: {missing.join(", ")}. Missing values are tracked as unknown, not zero.
                    Some foods only exist as incomplete database entries; this app can show that but not fix it.
                  </p>
                )}
                {chosen?.source === "off" && (
                  <p className="food-search__flag">
                    Community-contributed data (Open Food Facts) — check the numbers against the package. Nutrients it doesn't report are tracked as unknown.
                  </p>
                )}
                {chosen?.source === "usda" && chosen.microTotal > 0 && chosen.microTotal - chosen.microCount > missing.length && item.detail && (
                  <p className="muted">The search listing showed fewer nutrients than this entry's full record actually has; the full record is what gets logged.</p>
                )}
              </>
            )}
            {macros && (
              <p>
                <strong>{macros.protein}g</strong> protein · {macros.calories} cal · {macros.carbs}g carbs · {macros.fat}g fat
                {chosen?.source === "recipe" && " · logged as a recipe"}
              </p>
            )}
            {reason && <p className="muted">{reason}</p>}
          </div>
        );
      })}

      {items.length > 0 && (
        <div className="food-search__actions">
          <button type="button" className="primary" disabled={blocked || saving} onClick={() => void handleSave()}>
            {saving ? "Saving…" : confirmLabel}
          </button>
        </div>
      )}
    </div>
  );
}
