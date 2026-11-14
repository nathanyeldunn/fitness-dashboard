import { useState } from "react";
import { DailyLog } from "./DailyLog";
import { RecipeManager } from "./RecipeManager";
import { CustomFoodManager } from "./CustomFoodManager";

type SubTab = "log" | "recipes" | "foods";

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
          Log
        </button>
        <button
          type="button"
          className={subTab === "recipes" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
          onClick={() => setSubTab("recipes")}
        >
          Recipes
        </button>
        <button
          type="button"
          className={subTab === "foods" ? "app-nav__tab app-nav__tab--active" : "app-nav__tab"}
          onClick={() => setSubTab("foods")}
        >
          Foods
        </button>
      </nav>

      {subTab === "log" && <DailyLog date={date} onChanged={onChanged} />}
      {subTab === "recipes" && <RecipeManager />}
      {subTab === "foods" && <CustomFoodManager />}
    </div>
  );
}
