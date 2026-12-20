import { useState } from "react";
import { imageToBase64, lookupLabel, type LabelFoodApi } from "../lib/aiApi";

export interface LabelResult {
  name: string;
  servingLabel: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  micros: Record<string, number>;
}

interface Props {
  onUse: (food: LabelResult) => void;
  onClose: () => void;
}

const MICRO_LABELS: [string, string][] = [
  ["sodium", "Sodium (mg)"], ["potassium", "Potassium (mg)"], ["calcium", "Calcium (mg)"],
  ["iron", "Iron (mg)"], ["vitaminC", "Vitamin C (mg)"], ["vitaminD", "Vitamin D (mcg)"],
];

/** Photo of a Nutrition Facts panel -> editable per-serving numbers. Nothing is used until the user confirms. */
export function LabelScanner({ onUse, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [read, setRead] = useState<LabelFoodApi | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({});

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    setRead(null);
    try {
      const data = await imageToBase64(file);
      setThumb(`data:image/jpeg;base64,${data}`);
      const food = await lookupLabel(data, "image/jpeg");
      if (!food) {
        setError("Couldn't read a full Nutrition Facts label (need calories, protein, carbs and fat). Retake the photo flat, in good light, with the whole panel in view.");
        return;
      }
      setRead(food);
      setF({
        name: food.name ?? "", serving: food.servingLabel,
        calories: String(food.calories), protein: String(food.protein), carbs: String(food.carbs), fat: String(food.fat),
        ...Object.fromEntries(MICRO_LABELS.map(([k]) => [k, food.micros[k] !== undefined ? String(food.micros[k]) : ""])),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't read that photo.");
    } finally {
      setBusy(false);
    }
  }

  const num = (k: string) => parseFloat(f[k] ?? "");
  const valid = ["calories", "protein", "carbs", "fat"].every((k) => Number.isFinite(num(k)) && num(k) >= 0) && (f.name ?? "").trim() !== "";

  function confirm() {
    const micros: Record<string, number> = {};
    for (const [k] of MICRO_LABELS) if (Number.isFinite(num(k)) && num(k) >= 0) micros[k] = num(k);
    onUse({
      name: f.name.trim(), servingLabel: f.serving.trim() || "serving",
      calories: num("calories"), protein: num("protein"), carbs: num("carbs"), fat: num("fat"), micros,
    });
  }

  const field = (k: string, label: string, mode: "text" | "decimal" = "decimal") => (
    <label className="label-scanner__field" key={k}>
      <span>{label}</span>
      <input inputMode={mode} value={f[k] ?? ""} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value }))} />
    </label>
  );

  return (
    <div className="label-scanner">
      <p className="muted">Take a clear photo of the Nutrition Facts panel. Numbers are read as printed (per serving) — you confirm them before anything is logged.</p>
      <div className="food-search__actions">
        <label className="primary label-scanner__pick">
          {busy ? "Reading…" : thumb ? "Retake photo" : "Take photo"}
          <input type="file" accept="image/*" capture="environment" hidden disabled={busy} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
      {thumb && <img className="label-scanner__thumb" src={thumb} alt="Your label photo" />}
      {error && <p className="error">{error}</p>}
      {read && (
        <div className="label-scanner__form">
          {read.warning && <p className="error">{read.warning}</p>}
          {field("name", "Food name", "text")}
          {field("serving", "Serving size", "text")}
          {field("calories", "Calories")}
          {field("protein", "Protein (g)")}
          {field("carbs", "Carbs (g)")}
          {field("fat", "Fat (g)")}
          {MICRO_LABELS.map(([k, l]) => field(k, l))}
          <div className="food-search__actions">
            <button type="button" className="primary" disabled={!valid} onClick={confirm}>Use these numbers</button>
          </div>
        </div>
      )}
    </div>
  );
}
