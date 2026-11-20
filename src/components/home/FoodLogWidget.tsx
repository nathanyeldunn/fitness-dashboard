import { useEffect, useState } from "react";
import { getNutritionSnapshot, type NutritionSnapshot } from "../../lib/db/todayNutrition";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

const MAX_ROWS = 3;

function FoodLog({ navigate }: WidgetRenderProps) {
  const [snap, setSnap] = useState<NutritionSnapshot | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getNutritionSnapshot().then((s) => !cancelled && setSnap(s));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!snap) return null;
  const { entries, totals } = snap;
  const shown = entries.slice(-MAX_ROWS).reverse();
  const hidden = entries.length - shown.length;

  return (
    <div className="pw fw">
      <div className="fw__head">
        <span className="pw__label">Logged today</span>
        <span className="pw__label">{Math.round(totals.protein)} g</span>
      </div>
      {entries.length === 0 ? (
        <span className="pw__none fw__empty">Nothing logged yet</span>
      ) : (
        <ul className="pw__list fw__list">
          {shown.map((e) => (
            <li key={e.id}>
              <span className="pw__meal">{e.recipeName}</span>
              <span className="pw__label">{Math.round(e.proteinPerServing * e.servings)} g</span>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 && <span className="pw__label">+{hidden} more</span>}
      {entries.length === 0 && (
        <button type="button" className="pw__log" onClick={() => navigate("log-food")}>
          + Log meal
        </button>
      )}
    </div>
  );
}

export const foodLogWidget: WidgetDefinition = {
  id: "food-log",
  title: "Food logged today",
  description: "Today's meals with the protein in each.",
  sizes: ["small"],
  defaultSize: "small",
  category: "Nutrition",
  route: "expand-protein",
  render: (props) => <FoodLog {...props} />,
};
