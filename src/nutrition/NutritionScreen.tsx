import { useState } from "react";
import { CustomFoodManager } from "../components/CustomFoodManager";
import { GoalSettingsForm } from "../components/GoalSettingsForm";
import { DateStepper } from "../components/home/DateStepper";
import { EmbeddedContext } from "../components/home/embedded";
import { AddSheet, EntryRow, MEALS } from "../components/home/LogFoodScreen";
import { MicronutrientsExpanded } from "../components/home/MicronutrientsExpanded";
import { ProgressRing } from "../components/home/ProgressRing";
import { SupplementsExpanded } from "../components/home/SupplementsExpanded";
import { WaterExpanded } from "../components/home/WaterExpanded";
import { RecipeManager } from "../components/RecipeManager";
import { Sheet } from "../components/Sheet";
import { TdeeSettings } from "../components/TdeeSettings";
import { addDaysISO, todayISO } from "../lib/dateUtils";
import { computeDailyTotals, deleteLogEntry, getAllRecipes, getLogEntriesInRange, logFood, logQuickFood, updateLogEntryServings } from "../lib/db/nutrition";
import type { FoodLogEntryRecord, MealType } from "../lib/db/schema";
import { getSupplementLogEntriesForDate, getSupplements, setSupplementTaken } from "../lib/db/supplements";
import { getNutritionSnapshot } from "../lib/db/todayNutrition";
import { addWater, getWaterEntry } from "../lib/db/water";
import { mealForHour } from "../lib/mealTime";
import { useDbData } from "../timeline/useDbData";
import "./nutrition.css";

type SheetId = "add" | "goals" | "tdee" | "settings" | "water" | "supplements" | "micros" | "recipes" | "foods";

const TITLES: Record<Exclude<SheetId, "add">, string> = {
  settings: "Goals and targets",
  goals: "Goals",
  tdee: "Calorie target",
  water: "Water",
  supplements: "Supplements",
  micros: "Micronutrients",
  recipes: "Recipes",
  foods: "Foods",
};

const CUPS = 8;
const view = { date: todayISO() };

const r0 = (n: number) => Math.round(n);
const share = (v: number, goal: number | null) => (goal && goal > 0 ? v / goal : 0);
const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const proteinOf = (e: FoodLogEntryRecord) => e.proteinPerServing * e.servings;

async function load(date: string) {
  const [snap, week, water, recipes, supplements, taken] = await Promise.all([
    getNutritionSnapshot(date),
    getLogEntriesInRange(addDaysISO(date, -6), date),
    getWaterEntry(date),
    getAllRecipes(),
    getSupplements(),
    getSupplementLogEntriesForDate(date),
  ]);
  return { snap, week, ounces: water?.ounces ?? 0, recipes, supplements, taken: new Set(taken.map((t) => t.supplementId)) };
}

export function NutritionScreen() {
  const [date, setDate] = useState(view.date);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const [meal, setMeal] = useState<MealType>("breakfast");
  const [editing, setEditing] = useState<string | null>(null);
  const data = useDbData(date, () => load(date));

  function pick(next: string) {
    view.date = next;
    setDate(next);
    setEditing(null);
  }

  function openAdd() {
    setMeal(mealForHour(new Date().getHours()));
    setSheet("add");
  }

  const close = () => setSheet(null);

  return (
    <div className="nutrition">
      <div className="nu-title">
        <p className="tl-eyebrow nu-eyebrow">Nutrition</p>
        {date !== todayISO() && (
          <button type="button" className="link-button" onClick={() => pick(todayISO())}>
            Today
          </button>
        )}
      </div>
      <DateStepper date={date} onChange={pick} />
      {data && <Body data={data} date={date} editing={editing} onEdit={setEditing} onAdd={openAdd} onSheet={setSheet} />}

      {sheet === "add" && data && (
        <AddSheet
          label={MEALS.find((m) => m.type === meal)!.label}
          picker={
            <div className="bwe__chips">
              {MEALS.map((m) => (
                <button key={m.type} type="button" className={meal === m.type ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => setMeal(m.type)}>
                  {m.label}
                </button>
              ))}
            </div>
          }
          recipes={data.recipes}
          onClose={close}
          onRecipe={(r) => void logFood(r, date, 1, meal).then(close)}
          onQuick={async (description, macros, micros, recipeId = null, servings = 1) => {
            await logQuickFood(description, macros, date, meal, micros ?? undefined, recipeId, servings);
          }}
        />
      )}

      {sheet && sheet !== "add" && (
        <Sheet onClose={close}>
          <div className="progressive-overload-sheet__header">
            <h2>{TITLES[sheet]}</h2>
            <button type="button" className="link-button" onClick={close}>
              Done
            </button>
          </div>
          {sheet === "settings" && (
            <>
              <button type="button" className="nu-row" onClick={() => setSheet("goals")}>
                <b>Protein, carb, fat and water goals</b>
                <span className="muted">›</span>
              </button>
              <button type="button" className="nu-row" onClick={() => setSheet("tdee")}>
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
          {/* The detail views open on the shown date, without their own header. */}
          <EmbeddedContext.Provider value={date}>
            {sheet === "water" && <WaterExpanded onBack={close} />}
            {sheet === "supplements" && <SupplementsExpanded onBack={close} />}
            {sheet === "micros" && <MicronutrientsExpanded onBack={close} />}
          </EmbeddedContext.Provider>
        </Sheet>
      )}
    </div>
  );
}

function Macro({ label, value, goal, color }: { label: string; value: number; goal: number; color: string }) {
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
      <ProgressRing size={76} strokeWidth={7} fraction={share(value, goal)} color="var(--accent)">
        <b>{r0(share(value, goal) * 100)}%</b>
      </ProgressRing>
      <span className="muted">{left >= 0 ? `${left}g left` : `${-left}g over`}</span>
    </div>
  );
}

function Body({
  data,
  date,
  editing,
  onEdit,
  onAdd,
  onSheet,
}: {
  data: Awaited<ReturnType<typeof load>>;
  date: string;
  editing: string | null;
  onEdit: (id: string | null) => void;
  onAdd: () => void;
  onSheet: (s: SheetId) => void;
}) {
  const { snap, week, ounces, supplements, taken } = data;
  const { totals, goals, calorieGoal, entries } = snap;
  const calLeft = calorieGoal ? r0(calorieGoal - totals.calories) : null;
  const waterGoal = goals.waterGoalGal * 128;
  const cup = Math.round(waterGoal / CUPS) || 16;
  const order = [...MEALS.map((m) => m.type), "other"];
  const meals = [...entries].sort((a, b) => order.indexOf(a.mealType) - order.indexOf(b.mealType));
  const days = Array.from({ length: 7 }, (_, i) => addDaysISO(date, i - 6)).map((d) => ({ date: d, protein: computeDailyTotals(week.filter((e) => e.loggedDate === d)).protein }));
  const logged = days.filter((d) => d.protein > 0);
  const max = Math.max(goals.proteinGoalG, ...days.map((d) => d.protein), 1);
  const sources = [...entries].sort((a, b) => proteinOf(b) - proteinOf(a)).filter((e) => proteinOf(e) > 0).slice(0, 3);
  const byMeal = MEALS.map((m) => ({
    label: m.label,
    g: entries.filter((e) => e.mealType === m.type || (m.type === "snack" && e.mealType === "other")).reduce((n, e) => n + proteinOf(e), 0),
  }));

  return (
    <>
      <section className="nu-card">
        <div className="nu-head">
          <h2>Macros and calories</h2>
          <button type="button" className="nu-info" aria-label="Goals and targets" onClick={() => onSheet("settings")}>
            i
          </button>
        </div>
        <div className="nu-macros">
          <Macro label="Protein" value={totals.protein} goal={goals.proteinGoalG} color="var(--macro-protein)" />
          <Macro label="Carbs" value={totals.carbs} goal={goals.carbsGoalG} color="var(--macro-carbs)" />
          <Macro label="Fat" value={totals.fat} goal={goals.fatGoalG} color="var(--macro-fat)" />
        </div>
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
      </section>

      <div className="nu-cols">
        <section className="nu-card">
          <div className="nu-head">
            <h2>Logged meals</h2>
            <button type="button" className="nu-btn" onClick={onAdd}>
              + Add meal
            </button>
          </div>
          {meals.length === 0 && <p className="muted">Nothing logged yet.</p>}
          {meals.map((e) => (
            <div key={e.id} className="nu-meal">
              <button type="button" aria-expanded={editing === e.id} onClick={() => onEdit(editing === e.id ? null : e.id)}>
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

        <div>
          <section className="nu-card">
            <div className="nu-head">
              <h2>Water</h2>
              <button type="button" className="nu-btn" onClick={() => onSheet("water")}>
                More
              </button>
            </div>
            <p className="nu-water">
              <b>{r0(ounces)} oz</b>
              <span className="muted">
                / {r0(waterGoal)} oz · {r0(share(ounces, waterGoal) * 100)}%
              </span>
            </p>
            <span className="pw__bar">
              <i style={{ width: `${Math.min(100, share(ounces, waterGoal) * 100)}%`, background: "var(--accent)" }} />
            </span>
            <div className="nu-cups" aria-hidden="true">
              {Array.from({ length: CUPS }, (_, i) => (
                <i key={i} className={ounces >= cup * (i + 1) ? "nu-cup nu-cup--full" : "nu-cup"} />
              ))}
            </div>
            <button type="button" className="nu-btn nu-btn--wide" onClick={() => void addWater(date, cup)}>
              + Log {cup} oz
            </button>
          </section>

          <section className="nu-card">
            <div className="nu-head">
              <h2>Supplements</h2>
              <button type="button" className="nu-btn" onClick={() => onSheet("supplements")}>
                View all
              </button>
            </div>
            {supplements.length === 0 && <p className="muted">No supplements listed yet.</p>}
            {supplements.map((s) => (
              <label key={s.id} className="nu-row">
                <span>
                  <b>{s.name}</b>
                  <span className="muted">{s.doseLabel}</span>
                </span>
                <input type="checkbox" checked={taken.has(s.id)} onChange={(ev) => void setSupplementTaken(s, date, ev.target.checked)} />
              </label>
            ))}
          </section>
        </div>
      </div>

      <section className="nu-card">
        <div className="nu-head">
          <h2>Protein</h2>
          <span className="muted">{logged.length > 0 ? `7-day avg ${r0(logged.reduce((n, d) => n + d.protein, 0) / logged.length)} g` : "No days logged"}</span>
        </div>
        <div className="pe__chart" aria-label="Protein for the last seven days">
          <span className="pe__goal" style={{ bottom: `${(goals.proteinGoalG / max) * 100}%` }} />
          {days.map((d) => (
            <div key={d.date} className="pe__col">
              <i className={d.date === date ? "pe__bar pe__bar--sel" : "pe__bar"} style={{ height: `${(d.protein / max) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="nu-head muted pe__axis">
          <span>{shortDay(days[0].date)}</span>
          <span>Goal {r0(goals.proteinGoalG)} g</span>
          <span>{date === todayISO() ? "Today" : shortDay(date)}</span>
        </div>
        <div className="nu-bymeal">
          {byMeal.map((m) => (
            <span key={m.label}>
              <b>{r0(m.g)} g</b>
              {m.label}
            </span>
          ))}
        </div>
        {sources.length > 0 && <span className="muted">Biggest sources: {sources.map((e) => `${e.recipeName} ${r0(proteinOf(e))} g`).join(", ")}</span>}
      </section>

      <section className="nu-card">
        {(
          [
            ["micros", "Micronutrients"],
            ["recipes", "Recipes"],
            ["foods", "Custom foods"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" className="nu-row" onClick={() => onSheet(id)}>
            <b>{label}</b>
            <span className="muted">›</span>
          </button>
        ))}
      </section>
    </>
  );
}
