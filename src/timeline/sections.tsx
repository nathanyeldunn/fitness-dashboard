/** The Status, Sleep, Meals and Body sections. Workout has its own file. */
import { IconGoals, IconMoon, IconPerson, IconUtensils } from "../components/icons";
import { BodyweightExpanded } from "../components/home/BodyweightExpanded";
import { EmbeddedContext } from "../components/home/embedded";
import { LogFoodScreen } from "../components/home/LogFoodScreen";
import { MicronutrientsExpanded } from "../components/home/MicronutrientsExpanded";
import { ModalityCard, SleepCard } from "../components/home/RecoveryExpanded";
import { SupplementsExpanded } from "../components/home/SupplementsExpanded";
import { WaterExpanded } from "../components/home/WaterExpanded";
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
import { countTaken, getSupplementLogEntriesForDate, getSupplements } from "../lib/db/supplements";
import { SubSection, TimelineSection } from "./TimelineSection";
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
    const [entries, goals, water, supplements, taken] = await Promise.all([
      getLogEntriesForDate(date),
      getGoalSettings(),
      getWaterEntry(date),
      getSupplements(),
      getSupplementLogEntriesForDate(date),
    ]);
    return { totals: computeDailyTotals(entries), count: entries.length, goals, water: water?.ounces ?? 0, supplements, taken };
  });
  const isToday = date === todayISO();
  const protein = data ? Math.round(data.totals.protein) : 0;
  const taken = data ? countTaken(data.supplements, data.taken) : 0;
  return (
    <TimelineSection
      id="meals"
      icon={<IconUtensils width={24} height={24} />}
      title="Meals"
      value={data && `${protein} / ${data.goals.proteinGoalG} g protein`}
      detail={data && `${Math.round(data.totals.calories).toLocaleString()} kcal · ${data.water} oz water`}
      progress={data ? protein / data.goals.proteinGoalG : 0}
    >
      <EmbeddedContext.Provider value={date}>
        {data && (
          <div className="tl-macros">
            <span>Protein<b>{protein} g</b></span>
            <span>Carbs<b>{Math.round(data.totals.carbs)} g</b></span>
            <span>Fat<b>{Math.round(data.totals.fat)} g</b></span>
          </div>
        )}
        <LogFoodScreen date={date} onBack={() => {}} />
        <div>
          <SubSection id="water" title="Water" value={data && `${data.water} / ${Math.round(data.goals.waterGoalGal * 128)} oz`}>
            <WaterExpanded onBack={() => {}} />
          </SubSection>
          <SubSection id="supplements" title="Supplements" value={data && (data.supplements.length === 0 ? "None saved" : `${taken} of ${data.supplements.length} taken`)}>
            <SupplementsExpanded onBack={() => {}} />
          </SubSection>
          <SubSection id="micros" title="Micronutrients">
            {/* Re-read when what was eaten or taken changes. */}
            <MicronutrientsExpanded key={data ? `${data.count}-${data.totals.calories}-${data.taken.length}` : "loading"} onBack={() => {}} />
          </SubSection>
          {isToday && (
            <button type="button" className="tl-link" onClick={() => onOpenScreen("protein")}>
              <span>Protein detail and trends</span>
              <b>›</b>
            </button>
          )}
        </div>
      </EmbeddedContext.Provider>
    </TimelineSection>
  );
}

export function BodySection({ date, onOpenScreen }: { date: string; onOpenScreen: OpenScreen }) {
  const data = useDbData(date, async () => {
    const [weight, recovery] = await Promise.all([getBodyWeightEntry(date), loadRecoveryData(date)]);
    return { weight: weight?.weightLbs, recovery };
  });
  const cardio = data ? Math.round(data.recovery.minutes.cardio[6]) : 0;
  const sauna = data ? Math.round(data.recovery.minutes.sauna[6]) : 0;
  return (
    <TimelineSection
      id="body"
      icon={<IconPerson width={24} height={24} />}
      title="Body"
      value={data && (data.weight === undefined ? "No weigh-in" : `${data.weight} lb`)}
      detail={data && `Cardio ${cardio} min · Sauna ${sauna} min`}
    >
      <EmbeddedContext.Provider value={date}>
        <div>
          <SubSection id="weight" title="Bodyweight" value={data && (data.weight === undefined ? "Not logged" : `${data.weight} lb`)}>
            <BodyweightExpanded onBack={() => {}} />
          </SubSection>
          <SubSection id="cardio" title="Cardio" value={data && `${cardio} min`}>
            {data && <ModalityCard kind="cardio" date={date} data={data.recovery} onChanged={() => {}} />}
          </SubSection>
          <SubSection id="sauna" title="Sauna" value={data && `${sauna} min`}>
            {data && <ModalityCard kind="sauna" date={date} data={data.recovery} onChanged={() => {}} />}
          </SubSection>
          <button type="button" className="tl-link" onClick={() => onOpenScreen("recovery", date === todayISO() ? undefined : date)}>
            <span>Recovery week and targets</span>
            <b>›</b>
          </button>
        </div>
      </EmbeddedContext.Provider>
    </TimelineSection>
  );
}
