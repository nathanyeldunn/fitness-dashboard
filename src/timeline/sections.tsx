/** The Status, Sleep, Meals and Body sections. Workout has its own file. */
import { useState } from "react";
import { IconGoals, IconMoon, IconPerson, IconUtensils } from "../components/icons";
import { BodyweightExpanded } from "../components/home/BodyweightExpanded";
import { EmbeddedContext } from "../components/home/embedded";
import { ModalityCard, SleepCard } from "../components/home/RecoveryExpanded";
import { loadRecoveryData } from "../components/home/recoveryData";
import { computeDailyStatus } from "../lib/dailyStatus/compute";
import { COMPONENT_LABEL, describeComponent, fmtDuration } from "../lib/dailyStatus/describe";
import { addDaysISO, todayISO } from "../lib/dateUtils";
import { getDailyStatusInputs } from "../lib/db/dailyStatusInputs";
import { getBodyWeightEntry } from "../lib/db/bodyWeight";
import { loadNutrition } from "../nutrition/data";
import { MacrosCard, MealsCard, NutritionSheets, SupplementsCard, WaterCard, type SheetId } from "../nutrition/cards";
import { StatusInfo } from "../components/home/StatusInfo";
import { SubSection, TimelineSection } from "./TimelineSection";
import { useDbData } from "./useDbData";

/** Opens a detail view ("calendar", "protein", ...) or the food log ("log-food") for a date. */
export type OpenScreen = (id: string, date?: string) => void;

const weekday = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", timeZone: "UTC" });

/** How the day is going: the score, what makes it up and the last 7 days. Read only; logging happens in each section. */
export function StatusSection({ date }: { date: string }) {
  const [info, setInfo] = useState(false);
  const data = useDbData(date, async () => {
    const dates = Array.from({ length: 7 }, (_, i) => addDaysISO(date, i - 6));
    const inputs = await Promise.all(dates.map(getDailyStatusInputs));
    const statuses = inputs.map(computeDailyStatus);
    return {
      inputs: inputs[6],
      status: statuses[6],
      trend: dates.map((d, i) => ({ date: d, score: statuses[i].final === null ? null : Math.round(statuses[i].final) })),
    };
  });
  const status = data?.status;
  const final = status?.final == null ? null : Math.round(status.final);
  return (
    <TimelineSection
      id="status"
      icon={<IconGoals width={24} height={24} />}
      title="Status"
      value={status && (final === null ? "No score" : `${final} · ${status.label}`)}
      progress={(final ?? 0) / 100}
    >
      {data && status && (
        <>
          {status.capped && (
            <p className="muted">
              Capped at 70 (raw {status.raw === null ? "—" : Math.round(status.raw)}): {status.capReasons.map((k) => COMPONENT_LABEL[k].toLowerCase()).join(" and ")} scored under 50.
            </p>
          )}
          <div>
            {status.components.map((c) => (
              <div key={c.key} className="ds__row tl-status__row">
                <span className="expanded__row">
                  <span>
                    {COMPONENT_LABEL[c.key]} <span className="muted">{c.weight}%</span>
                  </span>
                  <strong className={c.score === null ? "muted" : undefined}>{c.score === null ? "—" : Math.round(c.score)}</strong>
                </span>
                <span className="ds__bar">
                  <i style={{ width: `${c.score ?? 0}%`, background: c.score !== null && c.score < 50 ? "var(--warning)" : "var(--accent)" }} />
                </span>
                <span className="muted">{describeComponent(c.key, data.inputs, c)}</span>
                {c.flags.filter((f) => f !== describeComponent(c.key, data.inputs, c)).map((f) => (
                  <span key={f} className="ds__flag">
                    {f}
                  </span>
                ))}
              </div>
            ))}
          </div>
          <span className="muted">Last 7 days</span>
          <div className="ds__trend">
            {data.trend.map((t) => (
              <div key={t.date} className={t.date === date ? "ds__day ds__day--on" : "ds__day"}>
                <span className="ds__num">{t.score ?? "—"}</span>
                <span className="ds__col">
                  <i style={{ height: `${t.score ?? 0}%` }} />
                </span>
                <span className="muted">{weekday(t.date)}</span>
              </div>
            ))}
          </div>
          <button type="button" className="link-button" onClick={() => setInfo(true)}>
            How it's calculated
          </button>
          {info && <StatusInfo onClose={() => setInfo(false)} />}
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

/** A smaller Nutrition tab for the shown day, built from the same pieces. */
export function MealsSection({ date, onOpenScreen }: { date: string; onOpenScreen: OpenScreen }) {
  const data = useDbData(date, () => loadNutrition(date));
  const [sheet, setSheet] = useState<SheetId | null>(null);
  const totals = data?.snap.totals;
  const goals = data?.snap.goals;
  const protein = totals ? Math.round(totals.protein) : 0;
  return (
    <TimelineSection
      id="meals"
      icon={<IconUtensils width={24} height={24} />}
      title="Meals"
      value={goals && `${protein} / ${goals.proteinGoalG} g protein`}
      detail={data && totals && `${Math.round(totals.calories).toLocaleString()} kcal · ${data.ounces} oz water`}
      progress={goals ? protein / goals.proteinGoalG : 0}
    >
      {data && (
        <div className="nutrition nu-compact">
          <MacrosCard data={data} onSheet={setSheet} compact />
          <MealsCard data={data} onSheet={setSheet} />
          <WaterCard key={date} data={data} date={date} compact />
          <SupplementsCard key={date} data={data} date={date} onSheet={setSheet} compact />
          <button type="button" className="tl-link" onClick={() => onOpenScreen("nutrition", date)}>
            <span>Open Nutrition</span>
            <b>›</b>
          </button>
          <NutritionSheets sheet={sheet} onSheet={setSheet} data={data} date={date} />
        </div>
      )}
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
