import { useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import { NutritionSummary } from "../NutritionSummary";
import { NutritionView } from "../NutritionView";
import { Sheet } from "../Sheet";

/** Today's existing nutrition panel (summary + Log / Recipes / Foods) in a sheet — the "full page" behind the Protein widget. */
export function NutritionSheet({ onClose, date = todayISO() }: { onClose: () => void; date?: string }) {
  const [refresh, setRefresh] = useState(0);
  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>Nutrition</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Done
        </button>
      </div>
      <NutritionSummary date={date} refreshSignal={refresh} />
      <NutritionView date={date} onChanged={() => setRefresh((n) => n + 1)} />
    </Sheet>
  );
}
