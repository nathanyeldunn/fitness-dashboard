import { useEffect, useState } from "react";
import { getAppSecret, lookupFood, parseFoodText, setAppSecret, type FoodState, type ParsedFoodItem } from "../lib/aiApi";
import { GRAMS_PORTION, parseSearchFoods, portionsFromDetail, type FoodPortion, type FoodSearchResult } from "../lib/foodSearch";
import { buildMicrosSnapshot, getFoodDetailViaProxy } from "../lib/db/usdaFoods";
import type { FoodLogMicrosRecord, UsdaFoodCacheRecord } from "../lib/db/schema";

type Macros = { protein: number; calories: number; carbs: number; fat: number };

interface Props {
  confirmLabel: string;
  onLog: (description: string, macros: Macros, micros: FoodLogMicrosRecord | null) => void | Promise<void>;
  onDone: () => void;
}

interface ReviewItem {
  key: number;
  parsed: ParsedFoodItem;
  state: FoodState;
  status: "loading" | "ready" | "nomatch" | "error";
  error?: string;
  candidates: FoodSearchResult[];
  selected: number;
  detail: UsdaFoodCacheRecord | null;
  portions: FoodPortion[];
  unitLabel: string;
  /** Unit was inferred (e.g. "3 eggs" -> "1 large"); the user should glance at it. */
  assumedUnit: boolean;
  /** No unit could be matched to a gram weight — save stays blocked until the user picks one. */
  unitUnresolved: boolean;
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
const UNIT_WORDS: Record<string, string[]> = {
  cup: ["cup"], cups: ["cup"], tbsp: ["tbsp", "tablespoon"], tablespoon: ["tbsp", "tablespoon"],
  tsp: ["tsp", "teaspoon"], teaspoon: ["tsp", "teaspoon"], ml: ["milliliters"], milliliter: ["milliliters"],
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const COUNT_WORDS = new Set(["", "each", "whole", "piece", "item", "unit", "serving"]);

function resolveUnit(
  unit: string | null,
  foodName: string,
  portions: FoodPortion[],
): { label: string; assumed: boolean; unresolved: boolean } {
  const u = unit?.trim().toLowerCase() ?? "";
  // The model sometimes returns the food itself as the unit ("3 eggs" -> unit "egg"); that is a plain count.
  const stem = u.replace(/e?s$/, "");
  const isCount = COUNT_WORDS.has(u) || (stem.length > 2 && foodName.toLowerCase().includes(stem));
  const weight = WEIGHT_ALIASES[u];
  if (weight) return { label: weight, assumed: false, unresolved: false };
  const measured = portions.filter((p) => p !== GRAMS_PORTION && !WEIGHT_PORTIONS.includes(p));
  const words = isCount ? [] : (UNIT_WORDS[u] ?? [u]);
  if (words.length) {
    const hit = measured.find((p) => words.some((w) => p.label.toLowerCase().includes(w)));
    if (hit) return { label: hit.label, assumed: false, unresolved: false };
  }
  // A plain count ("3 eggs") maps to the food's first measured portion, flagged as assumed.
  if (!words.length && measured.length) return { label: measured[0].label, assumed: true, unresolved: false };
  return { label: GRAMS_PORTION.label, assumed: false, unresolved: true };
}

function gramsOf(item: ReviewItem): number | null {
  const q = parseFloat(item.quantity);
  const portion = item.portions.find((p) => p.label === item.unitLabel);
  return Number.isFinite(q) && q > 0 && portion ? q * portion.gramsPerUnit : null;
}

function macrosOf(item: ReviewItem, grams: number): Macros | null {
  const c = item.candidates[item.selected];
  if (!c) return null;
  const f = grams / 100;
  return {
    protein: round1(c.proteinPer100g * f),
    calories: round1(c.caloriesPer100g * f),
    carbs: round1(c.carbsPer100g * f),
    fat: round1(c.fatPer100g * f),
  };
}

function blockReason(item: ReviewItem): string | null {
  if (item.status === "loading") return "Looking up…";
  if (item.status === "error") return item.error ?? "Lookup failed.";
  if (item.status === "nomatch") return "No USDA match — try rewording.";
  if (item.state === "unspecified") return "Choose raw or cooked.";
  if (item.unitUnresolved) return `Pick a unit — no gram weight found for "${item.parsed.unit ?? "that amount"}".`;
  if (gramsOf(item) === null) return "Enter an amount.";
  return null;
}

export function AiFoodLog({ confirmLabel, onLog, onDone }: Props) {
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

  /** Loads a candidate's portions and resolves the parsed unit against them. */
  async function applyCandidate(item: ReviewItem, selected: number, candidates: FoodSearchResult[]) {
    try {
      const detail = await getFoodDetailViaProxy(candidates[selected].id);
      const portions = [...portionsFromDetail(detail), ...WEIGHT_PORTIONS];
      const unit = resolveUnit(item.parsed.unit, item.parsed.name, portions);
      patch(item.key, {
        status: "ready", candidates, selected, detail, portions,
        unitLabel: unit.label, assumedUnit: unit.assumed, unitUnresolved: unit.unresolved,
      });
    } catch {
      // No serving-size data for this entry: fall back to grams only, user picks a unit/amount.
      patch(item.key, {
        status: "ready", candidates, selected, detail: null, portions: [GRAMS_PORTION, ...WEIGHT_PORTIONS],
        unitLabel: GRAMS_PORTION.label, assumedUnit: false, unitUnresolved: true,
      });
    }
  }

  async function runLookup(item: ReviewItem, state: FoodState) {
    patch(item.key, { status: "loading", state });
    const base = item.parsed.search_query;
    const query = state === "raw" || state === "cooked" ? (base.toLowerCase().includes(state) ? base : `${base} ${state}`) : base;
    try {
      const { foods, pickedFdcId } = await lookupFood(query, `${item.parsed.quantity ?? ""} ${item.parsed.unit ?? ""} ${item.parsed.name}`.trim());
      const candidates = parseSearchFoods(foods);
      if (candidates.length === 0) return patch(item.key, { status: "nomatch", candidates: [] });
      const picked = candidates.findIndex((c) => c.id === String(pickedFdcId));
      await applyCandidate(item, picked >= 0 ? picked : 0, candidates);
    } catch (e) {
      patch(item.key, { status: "error", error: e instanceof Error ? e.message : "Lookup failed." });
    }
  }

  async function handleParse() {
    setParsing(true);
    setError(null);
    setItems([]);
    try {
      const parsed = await parseFoodText(text);
      const fresh: ReviewItem[] = parsed.map((p, i) => ({
        key: i, parsed: p, state: p.state, status: "loading", candidates: [], selected: 0, detail: null,
        portions: [GRAMS_PORTION], unitLabel: GRAMS_PORTION.label, assumedUnit: false, unitUnresolved: false,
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
        const grams = gramsOf(item);
        const macros = grams !== null ? macrosOf(item, grams) : null;
        if (grams === null || !macros) continue;
        const micros = item.detail ? buildMicrosSnapshot(item.detail, grams) : null;
        await onLog(item.candidates[item.selected].description, macros, micros);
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
        placeholder="e.g. 3 eggs, 1.5 cups cooked rice, a scoop of whey"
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
        const grams = gramsOf(item);
        const macros = grams !== null ? macrosOf(item, grams) : null;
        const reason = blockReason(item);
        const lowConfidence = item.parsed.confidence !== "high";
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
                    void applyCandidate(item, Number(e.target.value), item.candidates);
                  }}
                >
                  {item.candidates.map((c, i) => (
                    <option key={c.id} value={i}>
                      {c.description}{c.brand ? ` · ${c.brand}` : ""}
                    </option>
                  ))}
                </select>
                <p className="muted">Source: USDA FoodData Central</p>
                <div className="food-search__unit-row">
                  <label className="calendar-view__field">
                    Amount
                    <input
                      type="number" inputMode="decimal" min="0" step="any" value={item.quantity}
                      onChange={(e) => patch(item.key, { quantity: e.target.value, assumedUnit: false })}
                    />
                  </label>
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
                </div>
                {item.assumedUnit && <p className="food-search__flag">Unit assumed — confirm it's right.</p>}
                {grams !== null && <p className="muted">≈ {round1(grams)}g</p>}
              </>
            )}
            {macros && (
              <p>
                <strong>{macros.protein}g</strong> protein · {macros.calories} cal · {macros.carbs}g carbs · {macros.fat}g fat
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
