/** The Status, Sleep, Meals and Body sections. Workout has its own file. */
import { IconGoals, IconMoon, IconPerson, IconUtensils } from "../components/icons";
import { SleepCard } from "../components/home/RecoveryExpanded";
import { loadRecoveryData } from "../components/home/recoveryData";
import { computeDailyStatus } from "../lib/dailyStatus/compute";
import { COMPONENT_LABEL, COMPONENT_TARGET, fmtDuration } from "../lib/dailyStatus/describe";
import { todayISO } from "../lib/dateUtils";
import { getDailyStatusInputs } from "../lib/db/dailyStatusInputs";
import { getGoalSettings } from "../lib/db/goals";
import { getNextAction } from "../lib/db/nextActionData";
import { computeDailyTotals, getLogEntriesForDate } from "../lib/db/nutrition";
import { getWaterEntry } from "../lib/db/water";
import { getBodyWeightEntry } from "../lib/db/bodyWeight";
import { getRecoveryEntriesInRange } from "../lib/db/recovery";
import { TimelineSection } from "./TimelineSection";
import { useDbData } from "./useDbData";

/** Opens a detail view ("calendar", "protein", ...) or the food log ("log-food") for a date. */
export type OpenScreen = (id: string, date?: string) => void;

const NEXT_SCREEN: Record<string, string> = {
  "expand-recovery": "recovery",
  "log-food": "log-food",
  "expand-today-workout": "today-workout",
  "expand-bodyweight": "bodyweight",
  "expand-water": "water",
};

export function StatusSection({ date, onOpenScreen }: { date: string; onOpenScreen: OpenScreen }) {
  const isToday = date === todayISO();
  const data = useDbData(date, async () => ({
    status: computeDailyStatus(await getDailyStatusInputs(date)),
    next: isToday ? await getNextAction() : null,
  }));
  const status = data?.status;
  const final = status?.final == null ? null : Math.round(status.final);
  const next = data?.next;
  return (
    <TimelineSection
      id="status"
      icon={<IconGoals width={24} height={24} />}
      title="Status"
      value={status && (final === null ? "No score" : `${final} · ${status.label}`)}
      detail={next ? `Next: ${next.title}` : undefined}
      progress={(final ?? 0) / 100}
    >
      {status && (
        <>
          {next?.route && (
            <button type="button" className="expanded__primary" onClick={() => onOpenScreen(NEXT_SCREEN[next.route!] ?? "daily-status")}>
              {next.title}
            </button>
          )}
          <div className="tl-rows">
            {status.components.map((c) => (
              <button key={c.key} type="button" className="tl-link" onClick={() => onOpenScreen(COMPONENT_TARGET[c.key], isToday ? undefined : date)}>
                <span>{COMPONENT_LABEL[c.key]}</span>
                <b>{c.score === null ? "—" : Math.round(c.score)}</b>
              </button>
            ))}
          </div>
          <button type="button" className="link-button" onClick={() => onOpenScreen("daily-status", isToday ? undefined : date)}>
            Full breakdown and 7-day trend
          </button>
        </>
      )}
    </TimelineSection>
  );
}

export function SleepSection({ date }: { date: string }) {
  const data = useDbData(date, () => loadRecoveryData(date));
  const entry = data?.nights[6].entry;
  return (
    <TimelineSection
      id="sleep"
      icon={<IconMoon width={24} height={24} />}
      title="Sleep"
      value={data && (entry ? fmtDuration(entry.durationMin) : "Not logged")}
      progress={data && entry ? entry.durationMin / (data.goals.sleepTargetMinH * 60) : 0}
    >
      {/* Re-made when the saved night changes, so the form never shows stale values. */}
      {data && <SleepCard key={entry?.loggedAt ?? "new"} date={date} data={data} onChanged={() => {}} />}
    </TimelineSection>
  );
}

export function MealsSection({ date, onOpenScreen }: { date: string; onOpenScreen: OpenScreen }) {
  const data = useDbData(date, async () => {
    const [entries, goals, water] = await Promise.all([getLogEntriesForDate(date), getGoalSettings(), getWaterEntry(date)]);
    return { totals: computeDailyTotals(entries), count: entries.length, goals, water: water?.ounces ?? 0 };
  });
  const isToday = date === todayISO();
  const protein = data ? Math.round(data.totals.protein) : 0;
  return (
    <TimelineSection
      id="meals"
      icon={<IconUtensils width={24} height={24} />}
      title="Meals"
      value={data && `${protein} / ${data.goals.proteinGoalG} g protein`}
      detail={data && `${Math.round(data.totals.calories).toLocaleString()} kcal · ${data.water} oz water`}
      progress={data ? protein / data.goals.proteinGoalG : 0}
    >
      {data && (
        <>
          <div className="tl-macros">
            <span>Protein<b>{protein} g</b></span>
            <span>Carbs<b>{Math.round(data.totals.carbs)} g</b></span>
            <span>Fat<b>{Math.round(data.totals.fat)} g</b></span>
          </div>
          <button type="button" className="expanded__primary" onClick={() => onOpenScreen("log-food", date)}>
            {data.count === 0 ? "Log a meal" : "View and add meals"}
          </button>
          {isToday && (
            <div className="tl-rows">
              {[["protein", "Protein detail"], ["water", "Water"], ["supplements", "Supplements"], ["micronutrients", "Micronutrients"]].map(([id, label]) => (
                <button key={id} type="button" className="tl-link" onClick={() => onOpenScreen(id)}>
                  <span>{label}</span>
                  <b>›</b>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </TimelineSection>
  );
}

export function BodySection({ date, onOpenScreen }: { date: string; onOpenScreen: OpenScreen }) {
  const data = useDbData(date, async () => {
    const [weight, recovery] = await Promise.all([getBodyWeightEntry(date), getRecoveryEntriesInRange(date, date)]);
    const minutes = (kind: "cardio" | "sauna") => recovery.find((r) => r.kind === kind)?.minutes ?? 0;
    return { weight: weight?.weightLbs, cardio: minutes("cardio"), sauna: minutes("sauna") };
  });
  return (
    <TimelineSection
      id="body"
      icon={<IconPerson width={24} height={24} />}
      title="Body"
      value={data && (data.weight === undefined ? "No weigh-in" : `${data.weight} lb`)}
      detail={data && `Cardio ${data.cardio} min · Sauna ${data.sauna} min`}
    >
      <div className="tl-rows">
        <button type="button" className="tl-link" onClick={() => onOpenScreen("bodyweight")}>
          <span>Bodyweight and goal mode</span>
          <b>›</b>
        </button>
        <button type="button" className="tl-link" onClick={() => onOpenScreen("recovery", date === todayISO() ? undefined : date)}>
          <span>Cardio and sauna</span>
          <b>›</b>
        </button>
      </div>
    </TimelineSection>
  );
}
