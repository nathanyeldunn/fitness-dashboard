import { useEffect, useState } from "react";
import { getNutritionSnapshot, type NutritionSnapshot } from "../../lib/db/todayNutrition";
import { subscribeHomeData } from "./dataBus";
import { ProgressRing } from "./ProgressRing";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const PROTEIN = "var(--macro-protein)";
const CAL = "var(--macro-calories)";
const CARBS = "var(--macro-carbs)";
const FAT = "var(--macro-fat)";

const r0 = (n: number) => Math.round(n);

function Bar({ label, text, fraction, color }: { label?: string; text?: string; fraction: number; color: string }) {
  return (
    <div>
      {label && (
        <div className="pw__barhead">
          <span>{label}</span>
          <span>{text}</span>
        </div>
      )}
      <div className="pw__bar">
        <i style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%`, background: color }} />
      </div>
    </div>
  );
}

const frac = (v: number, goal: number | null) => (goal && goal > 0 ? v / goal : 0);

function Protein({ size, page, navigate }: WidgetRenderProps) {
  const [snap, setSnap] = useState<NutritionSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => void getNutritionSnapshot().then((s) => !cancelled && setSnap(s));
    load();
    // A weigh-in changes the TDEE-based calorie goal.
    const unsub = subscribeHomeData(load);
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  if (!snap) return null;
  const { totals, goals, calorieGoal, entries } = snap;
  const pGoal = goals.proteinGoalG;

  const ringSize = size === "medium" ? 92 : 84;
  const ring = (
    <ProgressRing size={ringSize} fraction={frac(totals.protein, pGoal)} color={PROTEIN}>
      <b className="pw__ring-value">{r0(totals.protein)}</b>
      <span className="pw__ring-sub">of {r0(pGoal)} g</span>
    </ProgressRing>
  );

  if (size === "small") {
    const metric = {
      protein: { label: "Protein", value: totals.protein, goal: pGoal as number | null, unit: " g", color: PROTEIN },
      calories: { label: "Calories", value: totals.calories, goal: calorieGoal, unit: "", color: CAL },
      carbs: { label: "Carbs", value: totals.carbs, goal: goals.carbsGoalG as number | null, unit: " g", color: CARBS },
      fat: { label: "Fat", value: totals.fat, goal: goals.fatGoalG as number | null, unit: " g", color: FAT },
    }[page ?? "protein"] ?? { label: "Protein", value: totals.protein, goal: pGoal, unit: " g", color: PROTEIN };
    return (
      <div className="pw pw--center">
        <ProgressRing size={80} strokeWidth={8} fraction={frac(metric.value, metric.goal)} color={metric.color}>
          <b className="pw__ring-value">{r0(metric.value).toLocaleString()}</b>
          <span className="pw__ring-sub">{metric.goal ? `of ${r0(metric.goal).toLocaleString()}${metric.unit}` : "kcal"}</span>
        </ProgressRing>
        <span className="pw__label">{metric.label}</span>
      </div>
    );
  }

  const calText = calorieGoal ? `${r0(totals.calories).toLocaleString()} / ${calorieGoal.toLocaleString()}` : `${r0(totals.calories).toLocaleString()}`;

  if (size === "medium") {
    return (
      <div className="pw pw--row">
        {ring}
        <div className="pw__bars">
          <Bar label="Calories" text={calText} fraction={frac(totals.calories, calorieGoal)} color={CAL} />
          <Bar label="Carbs" text={`${r0(totals.carbs)} / ${r0(goals.carbsGoalG)} g`} fraction={frac(totals.carbs, goals.carbsGoalG)} color={CARBS} />
          <Bar label="Fat" text={`${r0(totals.fat)} / ${r0(goals.fatGoalG)} g`} fraction={frac(totals.fat, goals.fatGoalG)} color={FAT} />
        </div>
      </div>
    );
  }

  return (
    <div className="pw">
      <div className="pw__top">
        {ring}
        <div className="pw__bars pw__bars--tight">
          <Bar fraction={frac(totals.calories, calorieGoal)} color={CAL} />
          <Bar fraction={frac(totals.carbs, goals.carbsGoalG)} color={CARBS} />
          <Bar fraction={frac(totals.fat, goals.fatGoalG)} color={FAT} />
          <span className="pw__summary">
            {r0(totals.calories).toLocaleString()} kcal · {r0(totals.carbs)} C · {r0(totals.fat)} F
          </span>
        </div>
      </div>
      <span className="pw__label pw__label--list">Logged today</span>
      <ul className="pw__list">
        {entries.length === 0 && <li className="pw__none">Nothing logged yet</li>}
        {entries.map((e) => (
          <li key={e.id}>
            <span className="pw__meal">{e.recipeName}</span>
            <span className="pw__label">{r0(e.proteinPerServing * e.servings)} g</span>
          </li>
        ))}
      </ul>
      <button type="button" className="pw__log" onClick={() => navigate("log-food")}>
        + Log meal
      </button>
    </div>
  );
}

export const proteinWidget: WidgetDefinition = {
  id: "protein",
  title: "Protein",
  description: "Protein ring against your goal; small swipes through calories, carbs and fat rings too.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  /** Small swipes between rings; medium/large always show everything. */
  pages: [
    { id: "protein", label: "Protein" },
    { id: "carbs", label: "Carbs" },
    { id: "fat", label: "Fat" },
    { id: "calories", label: "Calories" },
  ],
  pagedSizes: ["small"],
  defaultPaged: true,
  category: "Nutrition",
  route: "expand-protein",
  render: (props) => <Protein {...props} />,
};
