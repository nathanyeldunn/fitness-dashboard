import { useEffect, useState, type ReactNode } from "react";
import type { FoodLogEntryRecord, FoodLogMicrosRecord, MealType, RecipeRecord } from "../../lib/db/schema";
import { AiFoodLog, type AiLogEntry } from "../AiFoodLog";
import { FoodSearch } from "../FoodSearch";
import { Sheet } from "../Sheet";

const r1 = (n: number) => Math.round(n * 10) / 10;

export const MEALS: { type: MealType; label: string }[] = [
  { type: "breakfast", label: "Breakfast" },
  { type: "lunch", label: "Lunch" },
  { type: "dinner", label: "Dinner" },
  { type: "snack", label: "Snack" },
];

type AddStep = "choose" | "recipe" | "lookup" | "describe";

export function EntryRow({ entry, onServings, onRemove }: { entry: FoodLogEntryRecord; onServings: (v: number) => void; onRemove: () => void }) {
  const [text, setText] = useState(String(entry.servings));
  useEffect(() => setText(String(entry.servings)), [entry.servings]);
  const step = (d: number) => {
    const next = Math.max(0.25, Math.round((entry.servings + d) * 100) / 100);
    if (next !== entry.servings) onServings(next);
  };
  return (
    <div className="lf__entry">
      <div className="expanded__row">
        <span className="expanded__ex">{entry.recipeName}</span>
        <span className="muted">{r1(entry.proteinPerServing * entry.servings)} g protein · {r1(entry.caloriesPerServing * entry.servings)} cal</span>
      </div>
      <div className="expanded__row">
        <div className="lf__step">
          <button type="button" aria-label="Fewer servings" onClick={() => step(-0.25)}>
            −
          </button>
          <input
            type="number"
            inputMode="decimal"
            min="0.25"
            step="0.25"
            value={text}
            aria-label="Servings"
            onChange={(e) => setText(e.target.value)}
            onBlur={() => {
              const v = parseFloat(text);
              if (Number.isFinite(v) && v > 0 && v !== entry.servings) onServings(v);
              else setText(String(entry.servings));
            }}
          />
          <span className="muted">serving{entry.servings === 1 ? "" : "s"}</span>
          <button type="button" aria-label="More servings" onClick={() => step(0.25)}>
            +
          </button>
        </div>
        <button type="button" className="link-button lf__remove" onClick={onRemove}>
          Remove
        </button>
      </div>
    </div>
  );
}

export function AddSheet({
  picker,
  label,
  recipes,
  onClose,
  onRecipe,
  onQuick,
}: {
  /** Shown above the choices, e.g. which meal to add to. */
  picker?: ReactNode;
  label: string;
  recipes: RecipeRecord[];
  onClose: () => void;
  onRecipe: (r: RecipeRecord) => void;
  onQuick: (
    description: string,
    macros: { protein: number; calories: number; carbs: number; fat: number },
    micros: FoodLogMicrosRecord | null,
    recipeId?: string | null,
    servings?: number,
  ) => Promise<void>;
}) {
  const [step, setStep] = useState<AddStep>("choose");
  const options: { key: Exclude<AddStep, "choose">; title: string; sub: string }[] = [
    { key: "recipe", title: "Saved recipe", sub: "Pick from your recipes with macros already entered" },
    { key: "lookup", title: "Look up a food", sub: "Search foods and pick an amount" },
    { key: "describe", title: "Describe a meal", sub: "Type what you ate and review the numbers before saving" },
  ];
  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>{step === "choose" ? `Add to ${label}` : options.find((o) => o.key === step)?.title}</h2>
        <button type="button" className="link-button" onClick={step === "choose" ? onClose : () => setStep("choose")}>
          {step === "choose" ? "Cancel" : "Back"}
        </button>
      </div>
      {step === "choose" && (
        <div className="lf__options">
          {picker}
          {options.map((o) => (
            <button key={o.key} type="button" className="lf__option" onClick={() => setStep(o.key)}>
              <span className="expanded__row">
                <strong>{o.title}</strong>
                <span className="muted">›</span>
              </span>
              <span className="muted">{o.sub}</span>
            </button>
          ))}
        </div>
      )}
      {step === "recipe" &&
        (recipes.length === 0 ? (
          <p className="muted">No recipes yet. Add one under Recipes on the Nutrition tab first.</p>
        ) : (
          <ul className="picker__list">
            {recipes.map((r) => (
              <li key={r.id}>
                <button type="button" className="picker__item" onClick={() => onRecipe(r)}>
                  {r.name}
                  <span className="muted">
                    {" "}
                    · {r.proteinPerServing}g protein · {r.caloriesPerServing} cal
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ))}
      {step === "lookup" && (
        <FoodSearch
          confirmLabel={`Log to ${label}`}
          onConfirm={async (description, _grams, macros, _source, micros) => {
            await onQuick(description, macros, micros);
            onClose();
          }}
        />
      )}
      {step === "describe" && (
        <AiFoodLog
          confirmLabel={`Log to ${label}`}
          onLog={(e: AiLogEntry) => onQuick(e.description, e.macros, e.micros, e.recipeId, e.servings)}
          onDone={onClose}
        />
      )}
    </Sheet>
  );
}
