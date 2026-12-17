import { useEffect, useState } from "react";
import { DateStepper } from "../components/home/DateStepper";
import { MEALS } from "../components/home/LogFoodScreen";
import { addDaysISO, todayISO } from "../lib/dateUtils";
import { computeDailyTotals } from "../lib/db/nutrition";
import { useDbData } from "../timeline/useDbData";
import { MacrosCard, MealsCard, NutritionSheets, SupplementsCard, WaterCard, type SheetId } from "./cards";
import { loadNutrition, proteinOf, r0, type NutritionData } from "./data";
import { nutritionView } from "./view";

const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

export function NutritionScreen() {
  const [date, setDate] = useState(nutritionView.date);
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const data = useDbData(date, () => loadNutrition(date));

  // Arriving from a water or supplements link: scroll to that card once it exists.
  useEffect(() => {
    if (!data || !nutritionView.focus) return;
    document.getElementById(`nu-${nutritionView.focus}`)?.scrollIntoView({ block: "center" });
    nutritionView.focus = null;
  }, [data]);

  function pick(next: string) {
    nutritionView.date = next;
    setDate(next);
  }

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
      {data && <Body data={data} date={date} onSheet={setSheet} />}
      {data && <NutritionSheets sheet={sheet} onSheet={setSheet} data={data} date={date} />}
    </div>
  );
}

function Body({ data, date, onSheet }: { data: NutritionData; date: string; onSheet: (s: SheetId) => void }) {
  const { snap, week } = data;
  const { goals, entries } = snap;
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
      <MacrosCard data={data} onSheet={onSheet} />

      <div className="nu-cols">
        <MealsCard key={date} data={data} onSheet={onSheet} />

        <div>
          <WaterCard key={date} data={data} date={date} />

          <SupplementsCard key={date} data={data} date={date} onSheet={onSheet} />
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
