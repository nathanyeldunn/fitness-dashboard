import { useEffect, useState } from "react";
import {
  GRAMS_PORTION,
  portionsFromDetail,
  searchUSDA,
  type FoodPortion,
  type FoodSearchResult,
  type UsdaConfirmedSource,
} from "../lib/foodSearch";
import { getUsdaApiKey, setUsdaApiKey } from "../lib/db/nutrition";
import { buildMicrosSnapshot, getFoodDetail } from "../lib/db/usdaFoods";
import { missingMicroLabels } from "../lib/micronutrients";
import type { FoodLogMicrosRecord, UsdaFoodCacheRecord } from "../lib/db/schema";

interface ScaledMacros {
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
}

interface Props {
  confirmLabel: string;
  onConfirm: (
    description: string,
    grams: number,
    macros: ScaledMacros,
    source: UsdaConfirmedSource,
    micros: FoodLogMicrosRecord | null,
  ) => void | Promise<void>;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function scaleByGrams(result: FoodSearchResult, grams: number): ScaledMacros {
  const factor = grams / 100;
  return {
    protein: round1(result.proteinPer100g * factor),
    calories: round1(result.caloriesPer100g * factor),
    carbs: round1(result.carbsPer100g * factor),
    fat: round1(result.fatPer100g * factor),
  };
}

export function FoodSearch({ confirmLabel, onConfirm }: Props) {
  const [online, setOnline] = useState(navigator.onLine);
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [editingKey, setEditingKey] = useState(false);

  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<FoodSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const [selected, setSelected] = useState<FoodSearchResult | null>(null);
  const [portions, setPortions] = useState<FoodPortion[]>([GRAMS_PORTION]);
  const [portionsLoading, setPortionsLoading] = useState(false);
  const [detail, setDetail] = useState<UsdaFoodCacheRecord | null>(null);
  const [portionsError, setPortionsError] = useState<string | null>(null);
  const [unitLabel, setUnitLabel] = useState(GRAMS_PORTION.label);
  const [quantity, setQuantity] = useState("100");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    void getUsdaApiKey().then(setApiKey);
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  async function handleSaveKey() {
    const trimmed = apiKeyInput.trim();
    await setUsdaApiKey(trimmed || null);
    setApiKey(trimmed || null);
    setEditingKey(false);
    setApiKeyInput("");
  }

  async function handleSearch() {
    const q = query.trim();
    if (!q || !apiKey) return;
    setSearching(true);
    setSearched(true);
    setSelected(null);
    setSearchError(null);
    try {
      setResults(await searchUSDA(q, apiKey));
    } catch (e) {
      setResults([]);
      setSearchError(e instanceof Error ? e.message : "USDA search failed.");
    } finally {
      setSearching(false);
    }
  }

  function handleSelectResult(r: FoodSearchResult) {
    setSelected(r);
    setPortions([GRAMS_PORTION]);
    setUnitLabel(GRAMS_PORTION.label);
    setQuantity("100");
    setPortionsError(null);
    setDetail(null);
    if (!apiKey) return;
    setPortionsLoading(true);
    getFoodDetail(r.id, apiKey)
      .then((fetched) => {
        setDetail(fetched);
        setPortions(portionsFromDetail(fetched));
      })
      .catch((e) => setPortionsError(e instanceof Error ? e.message : "Couldn't load extra units for this food."))
      .finally(() => setPortionsLoading(false));
  }

  function handleUnitChange(label: string) {
    setUnitLabel(label);
    setQuantity(label === GRAMS_PORTION.label ? "100" : "1");
  }

  const selectedPortion = portions.find((p) => p.label === unitLabel) ?? GRAMS_PORTION;
  const parsedQuantity = parseFloat(quantity);
  const grams =
    Number.isFinite(parsedQuantity) && parsedQuantity > 0 ? parsedQuantity * selectedPortion.gramsPerUnit : null;
  const scaled = selected && grams !== null ? scaleByGrams(selected, grams) : null;

  async function handleConfirm() {
    if (!selected || grams === null || !scaled) return;
    setConfirming(true);
    try {
      await onConfirm(selected.description, grams, scaled, {
        fdcId: selected.id,
        quantity: parsedQuantity,
        unitLabel: selectedPortion.label,
        gramsPerUnit: selectedPortion.gramsPerUnit,
        proteinPer100g: selected.proteinPer100g,
        caloriesPer100g: selected.caloriesPer100g,
        carbsPer100g: selected.carbsPer100g,
        fatPer100g: selected.fatPer100g,
      }, detail ? buildMicrosSnapshot(detail, grams) : null);
      setSelected(null);
      setQuery("");
      setResults([]);
      setSearched(false);
    } finally {
      setConfirming(false);
    }
  }

  if (!online) {
    return <p className="muted">Quick food lookup needs an internet connection — you're offline right now.</p>;
  }

  if (selected) {
    return (
      <div className="food-search__confirm">
        <p>
          <strong>{selected.description}</strong>
          {selected.brand && <span className="muted"> · {selected.brand}</span>}
          <span className="muted"> · USDA FoodData Central</span>
        </p>
        <p className="muted">
          Per 100g: {selected.proteinPer100g}g protein · {selected.caloriesPer100g} cal · {selected.carbsPer100g}g
          carbs · {selected.fatPer100g}g fat
        </p>
        <div className="food-search__unit-row">
          <label className="calendar-view__field">
            Amount
            <input type="number" inputMode="decimal" min="0" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          </label>
          <label className="calendar-view__field">
            Unit
            <select value={unitLabel} onChange={(e) => handleUnitChange(e.target.value)}>
              {portions.map((p) => (
                <option key={p.label} value={p.label}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {detail && missingMicroLabels(detail.nutrientsPer100g).length > 0 && (
          <p className="food-search__flag food-search__flag--block">
            Incomplete micronutrient data — no value for: {missingMicroLabels(detail.nutrientsPer100g).join(", ")}. Missing
            values are tracked as unknown, not zero.
          </p>
        )}
        {portionsLoading && <p className="muted">Loading this food's real serving sizes…</p>}
        {portionsError && (
          <p className="muted">{portionsError} You can still enter grams directly.</p>
        )}
        {grams !== null && unitLabel !== GRAMS_PORTION.label && <p className="muted">≈ {round1(grams)}g</p>}
        {scaled && (
          <p>
            <strong>{scaled.protein}g</strong> protein · {scaled.calories} cal · {scaled.carbs}g carbs · {scaled.fat}g
            fat
          </p>
        )}
        <div className="food-search__actions">
          <button type="button" className="primary" onClick={() => void handleConfirm()} disabled={!scaled || confirming}>
            {confirming ? "Saving…" : confirmLabel}
          </button>
          <button type="button" className="link-button" onClick={() => setSelected(null)}>
            Back to results
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="food-search">
      <div className="food-search__key-row">
        {apiKey ? (
          <span className="muted">USDA API key set.</span>
        ) : editingKey ? (
          <span className="food-search__key-input">
            <input
              type="text"
              placeholder="USDA FoodData Central API key"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
            />
            <button type="button" onClick={() => void handleSaveKey()}>
              Save
            </button>
            <button type="button" className="link-button" onClick={() => setEditingKey(false)}>
              Cancel
            </button>
          </span>
        ) : (
          <span className="muted">
            Add your free USDA FoodData Central API key to search.{" "}
            <button type="button" className="link-button" onClick={() => setEditingKey(true)}>
              Add USDA key
            </button>
          </span>
        )}
      </div>

      <div className="food-search__bar">
        <input
          type="text"
          placeholder="Search for a food, e.g. eggs, potato, milk"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleSearch();
          }}
        />
        <button type="button" onClick={() => void handleSearch()} disabled={!query.trim() || !apiKey || searching}>
          {searching ? "Searching…" : "Search"}
        </button>
      </div>

      {searched && !searching && (
        <div className="food-search__group">
          {searchError && <p className="error">{searchError}</p>}
          {!searchError && results.length === 0 && <p className="muted">No matches.</p>}
          <ul className="picker__list">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" className="picker__item" onClick={() => handleSelectResult(r)}>
                  {r.description}
                  {r.brand && <span className="muted"> · {r.brand}</span>}
                  {r.microsMissing.length > 0 && (
                    <span className="food-search__flag" title={`No data for: ${r.microsMissing.join(", ")}`}>
                      {r.microsMissing.length === 21 ? "No micronutrient data" : `Missing ${r.microsMissing.length} of 21 micronutrients`}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
