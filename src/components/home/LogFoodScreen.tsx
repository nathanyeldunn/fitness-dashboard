import { useEffect, useState, type ReactNode } from "react";
import type { FoodLogEntryRecord, FoodLogMicrosRecord, MealType, RecipeRecord } from "../../lib/db/schema";
import { deleteLogEntry, getAllRecipes, getLogEntriesForDate, logFood, logQuickFood, updateLogEntryServings } from "../../lib/db/nutrition";
import { getNutritionSnapshot, type NutritionSnapshot } from "../../lib/db/todayNutrition";
import { AiFoodLog, type AiLogEntry } from "../AiFoodLog";
import { CustomFoodManager } from "../CustomFoodManager";
import { FoodSearch } from "../FoodSearch";
import { RecipeManager } from "../RecipeManager";
import { Sheet } from "../Sheet";
import { useEmbeddedDate } from "./embedded";
import { ExpandedShell } from "./ExpandedShell";

const r1 = (n: number) => Math.round(n * 10) / 10;

export const MEALS: { type: MealType; label: string }[] = [
  { type: "breakfast", label: "Breakfast" },
  { type: "lunch", label: "Lunch" },
  { type: "dinner", label: "Dinner" },
  { type: "snack", label: "Snack" },
];

type Tab = "log" | "recipes" | "foods";
type AddStep = "choose" | "recipe" | "lookup" | "describe";

function macroLine(entries: FoodLogEntryRecord[]): string {
  if (entries.length === 0) return "Not logged yet";
  const t = entries.reduce(
    (n, e) => ({
      p: n.p + e.proteinPerServing * e.servings,
      c: n.c + e.caloriesPerServing * e.servings,
      cb: n.cb + e.carbsPerServing * e.servings,
      f: n.f + e.fatPerServing * e.servings,
    }),
    { p: 0, c: 0, cb: 0, f: 0 },
  );
  return `${r1(t.p)}P · ${r1(t.c)} cal · ${r1(t.cb)}C · ${r1(t.f)}F`;
}

interface Props {
  date: string;
  onBack: () => void;
  /** Text next to the back chevron; defaults to the Protein view it is normally opened from. */
  backLabel?: string;
}

/** Log food: the meal-by-meal log reached from the Protein view's Log food button, plus Recipes and Foods management. */
export function LogFoodScreen({ date, onBack, backLabel = "Protein" }: Props) {
  const embedded = useEmbeddedDate() !== null;
  const [tab, setTab] = useState<Tab>("log");
  const [entries, setEntries] = useState<FoodLogEntryRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [snap, setSnap] = useState<NutritionSnapshot | null>(null);
  const [adding, setAdding] = useState<MealType | null>(null);

  async function refresh() {
    const [e, r, s] = await Promise.all([getLogEntriesForDate(date), getAllRecipes(), getNutritionSnapshot(date)]);
    setEntries(e);
    setRecipes(r);
    setSnap(s);
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date]);

  async function run(action: () => Promise<unknown>) {
    await action();
    await refresh();
  }

  const other = entries.filter((e) => e.mealType === "other");
  const dateLabel = new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  const addingLabel = MEALS.find((m) => m.type === adding)?.label ?? "";

  return (
    <ExpandedShell title="Log food" backLabel={backLabel} onBack={onBack}>
      {snap && !embedded && (
        <div className="lf__sticky">
          <div className="expanded__row">
            <span>{dateLabel}</span>
            <span className="muted">{Math.round(snap.totals.calories).toLocaleString()} kcal</span>
          </div>
          <div className="expanded__row">
            <span>
              Protein {Math.round(snap.totals.protein)} / {Math.round(snap.goals.proteinGoalG)} g
            </span>
            <span className="muted">{Math.max(0, Math.round(snap.goals.proteinGoalG - snap.totals.protein))} g to go</span>
          </div>
          <div className="pw__bar">
            <i style={{ width: `${Math.min(100, (snap.totals.protein / Math.max(1, snap.goals.proteinGoalG)) * 100)}%`, background: "var(--macro-protein)" }} />
          </div>
        </div>
      )}

      <div className="lf__tabs" role="tablist">
        {(["log", "recipes", "foods"] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" className="btn-toggle btn-toggle--sm" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === "log" ? "Log" : t === "recipes" ? "Recipes" : "Foods"}
          </button>
        ))}
      </div>

      {tab === "log" && (
        <div className="expanded__body" style={{ marginTop: 0 }}>
          {MEALS.map(({ type, label }) => {
            const list = entries.filter((e) => e.mealType === type);
            return (
              <section key={type} className="expanded__card">
                <div className="expanded__row">
                  <div>
                    <h3>{label}</h3>
                    <span className="muted">{macroLine(list)}</span>
                  </div>
                  <button type="button" className="lf__plus" aria-label={`Add to ${label}`} onClick={() => setAdding(type)}>
                    +
                  </button>
                </div>
                {list.map((e) => (
                  <EntryRow key={e.id} entry={e} onServings={(v) => void run(() => updateLogEntryServings(e.id, v))} onRemove={() => void run(() => deleteLogEntry(e.id))} />
                ))}
              </section>
            );
          })}
          {other.length > 0 && (
            <section className="expanded__card">
              <div>
                <h3>Other</h3>
                <span className="muted">Logged before meal tracking</span>
              </div>
              {other.map((e) => (
                <EntryRow key={e.id} entry={e} onServings={(v) => void run(() => updateLogEntryServings(e.id, v))} onRemove={() => void run(() => deleteLogEntry(e.id))} />
              ))}
            </section>
          )}
        </div>
      )}
      {tab === "recipes" && <RecipeManager />}
      {tab === "foods" && <CustomFoodManager />}

      {adding && (
        <AddSheet
          label={addingLabel}
          recipes={recipes}
          onClose={() => setAdding(null)}
          onRecipe={(r) => void run(() => logFood(r, date, 1, adding)).then(() => setAdding(null))}
          onQuick={(description, macros, micros, recipeId = null, servings = 1) =>
            run(() => logQuickFood(description, macros, date, adding, micros ?? undefined, recipeId, servings))
          }
        />
      )}
    </ExpandedShell>
  );
}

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
          <p className="muted">No recipes yet. Add one in the Recipes tab first.</p>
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
