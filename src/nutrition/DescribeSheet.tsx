import { useState } from "react";
import { AiFoodLog } from "../components/AiFoodLog";
import { MEALS } from "../components/home/LogFoodScreen";
import { Sheet } from "../components/Sheet";
import { logQuickFood } from "../lib/db/nutrition";
import type { MealType } from "../lib/db/schema";
import { mealForHour } from "../lib/mealTime";

export function MealChips({ meal, onChange }: { meal: MealType; onChange: (m: MealType) => void }) {
  return (
    <div className="bwe__chips">
      {MEALS.map((m) => (
        <button key={m.type} type="button" className={meal === m.type ? "bwe__chip bwe__chip--on" : "bwe__chip"} onClick={() => onChange(m.type)}>
          {m.label}
        </button>
      ))}
    </div>
  );
}

/** One tap to "describe what you ate", with the meal picked by the time of day. */
export function DescribeSheet({ date, onClose }: { date: string; onClose: () => void }) {
  const [meal, setMeal] = useState<MealType>(() => mealForHour(new Date().getHours()));
  const label = MEALS.find((m) => m.type === meal)!.label;
  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>What did you eat?</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Cancel
        </button>
      </div>
      <MealChips meal={meal} onChange={setMeal} />
      <AiFoodLog
        autoFocus
        confirmLabel={`Log to ${label}`}
        onLog={(e) => logQuickFood(e.description, e.macros, date, meal, e.micros ?? undefined, e.recipeId, e.servings)}
        onDone={onClose}
      />
    </Sheet>
  );
}
