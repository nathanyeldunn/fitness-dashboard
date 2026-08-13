import { useState } from "react";
import { DailyFoodLog } from "./DailyFoodLog";
import { RecipeManager } from "./RecipeManager";

type SubTab = "log" | "recipes";

interface Props {
  date: string;
  onChanged?: () => void;
}

export function NutritionView({ date, onChanged }: Props) {
  const [subTab, setSubTab] = useState<SubTab>("log");

  return (
    <div className="nutrition-view">
      <nav className="app-nav">
        <button
          type="button"
          className={subTab === "log" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
          onClick={() => setSubTab("log")}
        >
          This Day's Log
        </button>
        <button
          type="button"
          className={subTab === "recipes" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
          onClick={() => setSubTab("recipes")}
        >
          Create a Recipe
        </button>
      </nav>

      {subTab === "log" ? <DailyFoodLog date={date} onChanged={onChanged} /> : <RecipeManager />}
    </div>
  );
}
