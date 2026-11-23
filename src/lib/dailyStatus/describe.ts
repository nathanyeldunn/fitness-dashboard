/** Plain-language lines for the detail page, built from the same inputs the calculator scored. Pure. */
import { clubScore, strengthChangePct } from "./strength";
import type { ComponentKey, ComponentResult, DailyStatusInputs } from "./types";

export const COMPONENT_LABEL: Record<ComponentKey, string> = {
  sleep: "Sleep",
  nutrition: "Nutrition",
  training: "Training",
  recovery: "Recovery",
  strength: "Strength",
  consistency: "Consistency",
};

/** Expanded view each component opens (ids match HomeView's `expanded` values). */
export const COMPONENT_TARGET: Record<ComponentKey, string> = {
  sleep: "recovery",
  nutrition: "protein",
  training: "weekly-training",
  recovery: "recovery",
  strength: "strength-score",
  consistency: "bodyweight",
};

export function fmtDuration(min: number): string {
  return `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`;
}

const r0 = (n: number) => Math.round(n);

/** One supporting line per component, or the prompt that fixes a missing one. */
export function describeComponent(key: ComponentKey, inputs: DailyStatusInputs, c: ComponentResult): string {
  switch (key) {
    case "sleep": {
      const s = inputs.sleep;
      if (!s) return "Log last night's sleep";
      return `${fmtDuration(s.durationMin)} · ${s.rested === null ? "No rested rating" : `rested ${s.rested}/10`}`;
    }
    case "nutrition": {
      const n = inputs.nutrition;
      if (n.protein === null) return n.isToday ? "Nothing logged yet" : "No food logged that day";
      return `${r0(n.protein)} of ${r0(n.proteinGoal)} g protein${c.provisional ? " · pace so far today" : ""}`;
    }
    case "training": {
      const t = inputs.training;
      if (!t.anyWorkoutEver) return "Finish a workout to start scoring";
      return `${t.done} ${t.done === 1 ? "session" : "sessions"} in the last 7 days · goal ${t.goal}`;
    }
    case "recovery": {
      const { cardio, sauna } = inputs.recovery;
      if (!cardio.adopted && !sauna.adopted) return "Log cardio or sauna";
      const days = (m: { minutesByDay: number[]; minutesGoal: number }) => m.minutesByDay.filter((x) => x >= m.minutesGoal).length;
      const parts: string[] = [];
      if (cardio.adopted) parts.push(`cardio ${days(cardio)}/${cardio.daysGoal} days`);
      if (sauna.adopted) parts.push(`sauna ${days(sauna)}/${sauna.daysGoal} days`);
      return parts.join(" · ");
    }
    case "strength": {
      const s = inputs.strength;
      if (s.fullTotal === null) return "Needs squat, bench and deadlift 1RMs";
      const pct = strengthChangePct(s);
      const change = pct === null ? "No 30-day baseline" : `${pct >= 0 ? "Up" : "Down"} ${Math.abs(Math.round(pct * 10) / 10)}% in 30 days`;
      return `${change} · 1000 lb club ${r0(clubScore(s.fullTotal))}%`;
    }
    case "consistency": {
      const c2 = inputs.consistency;
      if (!c2.anyFoodEver) return "Log food to start scoring";
      const body = c2.body.source === "mode" ? "body progress vs goal" : c2.body.source === "stability" ? "weight steady" : "no body trend yet";
      return `Food ${c2.daysWithFood} of 7 days · weigh-ins ${c2.weighIns} · ${body}`;
    }
  }
}
