import { useState } from "react";
import { CustomFoodManager } from "../components/CustomFoodManager";
import { GoalSettingsForm } from "../components/GoalSettingsForm";
import { EmbeddedContext } from "../components/home/embedded";
import { AddSheet, EntryRow, MEALS } from "../components/home/LogFoodScreen";
import { MicronutrientsExpanded } from "../components/home/MicronutrientsExpanded";
import { ProgressRing } from "../components/home/ProgressRing";
import { readSkipped, writeSkipped } from "../components/home/SupplementsWidget";
import { RecipeManager } from "../components/RecipeManager";
import { SupplementManager } from "../components/SupplementManager";
import { Sheet } from "../components/Sheet";
import { TdeeSettings } from "../components/TdeeSettings";
import { deleteLogEntry, logFood, logQuickFood, updateLogEntryServings } from "../lib/db/nutrition";
import type { MealType, SupplementRecord } from "../lib/db/schema";
import { addDaysISO } from "../lib/dateUtils";
import { countTaken, deleteSupplementLogEntry, setAllSupplementsTaken, setSupplementTaken } from "../lib/db/supplements";
import { addWater, deleteWaterEntry, logWater } from "../lib/db/water";
import { mealForHour } from "../lib/mealTime";
import { proteinOf, r0, share, type NutritionData } from "./data";
import { DescribeSheet, MealChips } from "./DescribeSheet";
import "./nutrition.css";

const CUPS = 8;

/* The pieces shared by the Nutrition tab and the smaller Meals section on Today. */

export type SheetId = "add" | "describe" | "goals" | "tdee" | "settings" | "supplements" | "micros" | "recipes" | "foods";

const TITLES: Record<Exclude<SheetId, "add" | "describe">, string> = {
  settings: "Goals and targets",
  goals: "Goals",
  tdee: "Calorie target",
  supplements: "Supplement list",
  micros: "Micronutrients",
  recipes: "Recipes",
  foods: "Foods",
};

function Macro({ label, value, goal, color, size }: { label: string; value: number; goal: number; color: string; size: number }) {
  const left = r0(goal - value);
  return (
    <div className="nu-macro">
      <span>
        <i style={{ background: color }} />
        {label}
      </span>
      <span className="muted">
        {r0(value)} / {r0(goal)}g
      </span>
      <ProgressRing size={size} strokeWidth={7} fraction={share(value, goal)} color="var(--accent)">
        <b>{r0(share(value, goal) * 100)}%</b>
      </ProgressRing>
      <span className="muted">{left >= 0 ? `${left}g left` : `${-left}g over`}</span>
    </div>
  );
}

export function MacrosCard({ data, onSheet, compact = false }: { data: NutritionData; onSheet: (s: SheetId) => void; compact?: boolean }) {
  const { totals, goals, calorieGoal } = data.snap;
  const calLeft = calorieGoal ? r0(calorieGoal - totals.calories) : null;
  const size = compact ? 52 : 76;
  return (
    <section className="nu-card">
      <div className="nu-head">
        <h2>Macros and calories</h2>
        <button type="button" className="nu-info" aria-label="Goals and targets" onClick={() => onSheet("settings")}>
          i
        </button>
      </div>
      <div className={compact ? "nu-macros nu-macros--four" : "nu-macros"}>
        <Macro size={size} label="Protein" value={totals.protein} goal={goals.proteinGoalG} color="var(--macro-protein)" />
        <Macro size={size} label="Carbs" value={totals.carbs} goal={goals.carbsGoalG} color="var(--macro-carbs)" />
        <Macro size={size} label="Fat" value={totals.fat} goal={goals.fatGoalG} color="var(--macro-fat)" />
        {compact && (
          <div className="nu-macro">
            <span>
              <i style={{ background: "var(--macro-calories)" }} />
              Calories
            </span>
            <span className="muted">
              {r0(totals.calories).toLocaleString()}
              {calorieGoal ? ` / ${r0(calorieGoal).toLocaleString()}` : " kcal"}
            </span>
            <ProgressRing size={size} strokeWidth={7} fraction={share(totals.calories, calorieGoal)} color="var(--accent)">
              <b>{calorieGoal ? `${r0(share(totals.calories, calorieGoal) * 100)}%` : "—"}</b>
            </ProgressRing>
            <span className="muted">{calLeft === null ? "no target" : calLeft >= 0 ? `${calLeft.toLocaleString()} left` : `${(-calLeft).toLocaleString()} over`}</span>
          </div>
        )}
      </div>
      {!compact && (
        <div className="nu-cals">
          <span>
            <i style={{ background: "var(--macro-calories)" }} />
            Calories
          </span>
          <span>
            <b>{r0(totals.calories).toLocaleString()}</b>
            {calorieGoal && <span className="muted"> / {r0(calorieGoal).toLocaleString()} kcal</span>}
          </span>
          {calorieGoal ? (
            <>
              <span className="pw__bar">
                <i style={{ width: `${Math.min(100, share(totals.calories, calorieGoal) * 100)}%`, background: "var(--accent)" }} />
              </span>
              <span className="muted">
                {r0(share(totals.calories, calorieGoal) * 100)}% · {calLeft! >= 0 ? `${calLeft!.toLocaleString()} kcal left` : `${(-calLeft!).toLocaleString()} kcal over`}
              </span>
            </>
          ) : (
            <button type="button" className="link-button" onClick={() => onSheet("tdee")}>
              Set up your calorie target
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function MealsCard({ data, onSheet }: { data: NutritionData; onSheet: (s: SheetId) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const { totals, entries } = data.snap;
  const order = [...MEALS.map((m) => m.type), "other"];
  const meals = [...entries].sort((a, b) => order.indexOf(a.mealType) - order.indexOf(b.mealType));
  return (
    <section className="nu-card">
      <div className="nu-head">
        <h2>Logged meals</h2>
        <span className="nu-actions">
          <button type="button" className="nu-btn" onClick={() => onSheet("describe")}>
            Describe
          </button>
          <button type="button" className="nu-btn" onClick={() => onSheet("add")}>
            + Add meal
          </button>
        </span>
      </div>
      {meals.length === 0 && <p className="muted">Nothing logged yet.</p>}
      {meals.map((e) => (
        <div key={e.id} className="nu-meal">
          <button type="button" aria-expanded={editing === e.id} onClick={() => setEditing(editing === e.id ? null : e.id)}>
            <span>
              <b>{e.recipeName}</b>
              <span className="muted">{MEALS.find((m) => m.type === e.mealType)?.label ?? "Other"}</span>
              <span className="muted">
                P {r0(proteinOf(e))}g · C {r0(e.carbsPerServing * e.servings)}g · F {r0(e.fatPerServing * e.servings)}g
              </span>
            </span>
            <span className="nu-meal__cal">
              <b>{r0(e.caloriesPerServing * e.servings).toLocaleString()}</b>
              <span className="muted">kcal</span>
            </span>
            <span className="muted">⋮</span>
          </button>
          {editing === e.id && <EntryRow entry={e} onServings={(v) => void updateLogEntryServings(e.id, v)} onRemove={() => void deleteLogEntry(e.id)} />}
        </div>
      ))}
      {meals.length > 0 && (
        <div className="nu-total">
          <div className="nu-head">
            <b>Total</b>
            <b>{r0(totals.calories).toLocaleString()} kcal</b>
          </div>
          <span className="muted">
            P {r0(totals.protein)}g · C {r0(totals.carbs)}g · F {r0(totals.fat)}g
          </span>
        </div>
      )}
    </section>
  );
}

/** Water for the day. Type an amount to add it, or edit the total to fix a mistake (0 clears the day). */
export function WaterCard({ data, date, compact = false }: { data: NutritionData; date: string; compact?: boolean }) {
  const { ounces } = data;
  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState(false);
  const goal = data.snap.goals.waterGoalGal * 128;
  const cup = Math.round(goal / CUPS) || 16;
  const byDate = new Map(data.waterWeek.map((e) => [e.loggedDate, e.ounces]));
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(date, i - 6)).map((d) => ({ date: d, oz: byDate.get(d) ?? 0 }));
  const logged = days.filter((d) => d.oz > 0);
  const max = Math.max(goal, ...days.map((d) => d.oz), 1);
  const valid = amount !== "" && (editing || Number(amount) > 0);

  function mode(next: boolean) {
    setEditing(next);
    setAmount(next ? String(r0(ounces)) : "");
  }

  async function save() {
    if (!valid) return;
    const n = Number(amount);
    if (!editing) await addWater(date, n);
    else if (n === 0) await deleteWaterEntry(date);
    else await logWater(date, n);
    mode(false);
  }

  return (
    <section className="nu-card" id="nu-water">
      <div className="nu-head">
        <h2>Water</h2>
        <button type="button" className="link-button" onClick={() => mode(!editing)}>
          {editing ? "Cancel" : "Edit total"}
        </button>
      </div>
      <p className="nu-water">
        <b>{r0(ounces)} oz</b>
        <span className="muted">
          / {r0(goal)} oz · {r0(share(ounces, goal) * 100)}%
        </span>
      </p>
      <span className="pw__bar">
        <i style={{ width: `${Math.min(100, share(ounces, goal) * 100)}%`, background: "var(--accent)" }} />
      </span>
      <div className="nu-cups" aria-hidden="true">
        {Array.from({ length: CUPS }, (_, i) => (
          <i key={i} className={ounces >= cup * (i + 1) ? "nu-cup nu-cup--full" : "nu-cup"} />
        ))}
      </div>
      <form
        className="nu-addwater"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={editing ? "Total ounces for the day" : "Ounces of water"} placeholder="Ounces" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 4))} />
        <button type="submit" className="nu-btn" disabled={!valid}>
          {editing ? "Set total" : "Add water"}
        </button>
      </form>
      {!compact && (
        <>
          <div className="nu-head muted">
            <span>Last 7 days</span>
            <span>{logged.length > 0 ? `avg ${r0(logged.reduce((n, d) => n + d.oz, 0) / logged.length)} oz` : "No days logged"}</span>
          </div>
          <div className="pe__chart" aria-label="Water for the last seven days">
            <span className="pe__goal" style={{ bottom: `${(goal / max) * 100}%` }} />
            {days.map((d) => (
              <div key={d.date} className="pe__col">
                <i className={d.date === date ? "pe__bar pe__bar--sel we__bar" : "pe__bar we__bar"} style={{ height: `${(d.oz / max) * 100}%` }} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** "Took my supplements", with per-item unchecking. In Meals the list is folded away until asked for. */
export function SupplementsCard({ data, date, onSheet, compact = false }: { data: NutritionData; date: string; onSheet: (s: SheetId) => void; compact?: boolean }) {
  const { supplements, taken, doses } = data;
  const [open, setOpen] = useState(!compact);
  const [skipped, setSkipped] = useState(() => readSkipped(date));
  const count = countTaken(supplements, doses);
  const on = count > 0;
  // Before the toggle is on, everything is pre-checked except what was unchecked earlier.
  const checked = (id: string) => (on ? taken.has(id) : !skipped.has(id));
  const others = doses.filter((d) => !supplements.some((s) => s.id === d.supplementId));

  function skip(next: Set<string>) {
    writeSkipped(date, next);
    setSkipped(next);
  }

  async function toggleAll() {
    if (!on) return setAllSupplementsTaken(date, true, skipped);
    skip(new Set(supplements.filter((s) => !taken.has(s.id)).map((s) => s.id)));
    await setAllSupplementsTaken(date, false);
  }

  async function toggleOne(s: SupplementRecord) {
    if (on) return setSupplementTaken(s, date, !taken.has(s.id));
    const next = new Set(skipped);
    if (!next.delete(s.id)) next.add(s.id);
    skip(next);
  }

  return (
    <section className="nu-card" id="nu-supplements">
      <div className="nu-head">
        <h2>Supplements</h2>
        {compact && supplements.length > 0 ? (
          <button type="button" className="link-button" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Hide list" : "Show list"}
          </button>
        ) : (
          <button type="button" className="link-button" onClick={() => onSheet("supplements")}>
            {supplements.length === 0 ? "Add supplements" : "Edit list"}
          </button>
        )}
      </div>
      {supplements.length === 0 ? (
        <p className="muted">No supplements listed yet.</p>
      ) : (
        <div className="nu-head">
          <span>
            Took my supplements <span className="muted">· {count} of {supplements.length}</span>
          </span>
          <button type="button" role="switch" aria-checked={on} aria-label="Took my supplements" className={on ? "sw__toggle sw__toggle--on" : "sw__toggle"} onClick={() => void toggleAll()} />
        </div>
      )}
      {open && (
        <div>
          {supplements.map((s) => (
            <label key={s.id} className="nu-row">
              <span>
                <b>{s.name}</b>
                <span className="muted">{checked(s.id) ? s.doseLabel : "skipped"}</span>
              </span>
              <input type="checkbox" checked={checked(s.id)} onChange={() => void toggleOne(s)} />
            </label>
          ))}
          {others.map((d) => (
            <div key={d.id} className="nu-row">
              <span>
                <b>{d.name}</b>
                <span className="muted">{["Other dose", d.doseLabel].filter(Boolean).join(" · ")}</span>
              </span>
              <button type="button" className="link-button" onClick={() => void deleteSupplementLogEntry(d.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Every sheet the cards can open. */
export function NutritionSheets({ sheet, onSheet, data, date }: { sheet: SheetId | null; onSheet: (s: SheetId | null) => void; data: NutritionData; date: string }) {
  const [meal, setMeal] = useState<MealType>(() => mealForHour(new Date().getHours()));
  const close = () => onSheet(null);
  return (
    <>
      {sheet === "add" && (
        <AddSheet
          label={MEALS.find((m) => m.type === meal)!.label}
          picker={
            <MealChips meal={meal} onChange={setMeal} />
          }
          recipes={data.recipes}
          onClose={close}
          onRecipe={(r) => void logFood(r, date, 1, meal).then(close)}
          onQuick={async (description, macros, micros, recipeId = null, servings = 1) => {
            await logQuickFood(description, macros, date, meal, micros ?? undefined, recipeId, servings);
          }}
        />
      )}

      {sheet === "describe" && <DescribeSheet date={date} onClose={close} />}

      {sheet && sheet !== "add" && sheet !== "describe" && (
        <Sheet onClose={close}>
          <div className="progressive-overload-sheet__header">
            <h2>{TITLES[sheet]}</h2>
            <button type="button" className="link-button" onClick={close}>
              Done
            </button>
          </div>
          {sheet === "settings" && (
            <>
              <button type="button" className="nu-row" onClick={() => onSheet("goals")}>
                <b>Protein, carb, fat and water goals</b>
                <span className="muted">›</span>
              </button>
              <button type="button" className="nu-row" onClick={() => onSheet("tdee")}>
                <b>Calorie target settings</b>
                <span className="muted">›</span>
              </button>
              <p className="muted">The calorie target is your estimated maintenance, adjusted for your goal mode.</p>
            </>
          )}
          {sheet === "goals" && <GoalSettingsForm />}
          {sheet === "tdee" && <TdeeSettings />}
          {sheet === "recipes" && <RecipeManager />}
          {sheet === "foods" && <CustomFoodManager />}
          {sheet === "supplements" && <SupplementManager />}
          {/* The detail views open on the shown date, without their own header. */}
          <EmbeddedContext.Provider value={date}>
            {sheet === "micros" && <MicronutrientsExpanded onBack={close} />}
          </EmbeddedContext.Provider>
        </Sheet>
      )}
    </>
  );
}
