import { useEffect, useState } from "react";
import { addDaysISO, todayISO } from "../../lib/dateUtils";
import { getRollingAverage } from "../../lib/db/bodyWeight";
import { computeDailyTotals, getLogEntriesInRange } from "../../lib/db/nutrition";
import type { MealType } from "../../lib/db/schema";
import { getNutritionSnapshot, type NutritionSnapshot } from "../../lib/db/todayNutrition";
import { GoalSettingsForm } from "../GoalSettingsForm";
import { Sheet } from "../Sheet";
import { TdeeSettings } from "../TdeeSettings";
import { DateStepper } from "./DateStepper";
import { ExpandedShell } from "./ExpandedShell";
import { LogFoodScreen } from "./LogFoodScreen";
import { ProgressRing } from "./ProgressRing";

const PROTEIN = "var(--macro-protein)";
const CAL = "var(--macro-calories)";
const CARBS = "var(--macro-carbs)";
const FAT = "var(--macro-fat)";

const r0 = (n: number) => Math.round(n);
const frac = (v: number, goal: number | null) => (goal && goal > 0 ? Math.min(1, v / goal) : 0);

const MEALS: { type: MealType[]; label: string }[] = [
  { type: ["breakfast"], label: "Breakfast" },
  { type: ["lunch"], label: "Lunch" },
  { type: ["dinner"], label: "Dinner" },
  { type: ["snack", "other"], label: "Snacks and other" },
];

function Bar({ label, text, fraction, color }: { label: string; text: string; fraction: number; color: string }) {
  return (
    <div>
      <div className="expanded__row">
        <span>{label}</span>
        <span>{text}</span>
      </div>
      <div className="pw__bar">
        <i style={{ width: `${fraction * 100}%`, background: color }} />
      </div>
    </div>
  );
}

interface Props {
  onBack: () => void;
}

/** Expanded view of the Protein widget: the day's protein, macros and calories, with a week of context. */
export function ProteinExpanded({ onBack }: Props) {
  const [date, setDate] = useState(todayISO());
  const [version, setVersion] = useState(0);
  const [snap, setSnap] = useState<NutritionSnapshot | null>(null);
  const [avgLbs, setAvgLbs] = useState<number | null>(null);
  const [week, setWeek] = useState<{ date: string; protein: number }[]>([]);
  const [sheet, setSheet] = useState<"goals" | "tdee" | null>(null);
  const [logging, setLogging] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const start = addDaysISO(date, -6);
    void Promise.all([getNutritionSnapshot(date), getRollingAverage(date, 7), getLogEntriesInRange(start, date)]).then(([s, rolling, entries]) => {
      if (cancelled) return;
      setSnap(s);
      setAvgLbs(rolling?.averageLbs ?? null);
      setWeek(
        Array.from({ length: 7 }, (_, i) => {
          const d = addDaysISO(start, i);
          return { date: d, protein: computeDailyTotals(entries.filter((e) => e.loggedDate === d)).protein };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [date, version]);

  const refresh = () => setVersion((v) => v + 1);

  if (logging) {
    return (
      <LogFoodScreen
        date={date}
        onBack={() => {
          setLogging(false);
          refresh();
        }}
      />
    );
  }

  return (
    <ExpandedShell title="Protein" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />
        {snap && (
          <Body snap={snap} avgLbs={avgLbs} week={week} date={date} onLog={() => setLogging(true)} onGoals={() => setSheet("goals")} onTdee={() => setSheet("tdee")} />
        )}
      </div>
      {(sheet === "goals" || sheet === "tdee") && (
        <Sheet
          onClose={() => {
            setSheet(null);
            refresh();
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>{sheet === "goals" ? "Goals" : "Calorie target"}</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setSheet(null);
                refresh();
              }}
            >
              Done
            </button>
          </div>
          {sheet === "goals" ? <GoalSettingsForm /> : <TdeeSettings />}
        </Sheet>
      )}
    </ExpandedShell>
  );
}

function Body({
  snap,
  avgLbs,
  week,
  date,
  onLog,
  onGoals,
  onTdee,
}: {
  snap: NutritionSnapshot;
  avgLbs: number | null;
  week: { date: string; protein: number }[];
  date: string;
  onLog: () => void;
  onGoals: () => void;
  onTdee: () => void;
}) {
  const { totals, goals, calorieGoal, entries } = snap;
  const pGoal = goals.proteinGoalG;
  const toGo = Math.round(pGoal - totals.protein);
  const proteinOf = (e: (typeof entries)[number]) => e.proteinPerServing * e.servings;

  const byMeal = MEALS.map((m) => ({ label: m.label, g: entries.filter((e) => m.type.includes(e.mealType)).reduce((n, e) => n + proteinOf(e), 0) }));
  const sources = [...entries].sort((a, b) => proteinOf(b) - proteinOf(a)).filter((e) => proteinOf(e) > 0).slice(0, 3);

  const loggedDays = week.filter((d) => d.protein > 0);
  const avg = loggedDays.length > 0 ? loggedDays.reduce((n, d) => n + d.protein, 0) / loggedDays.length : 0;
  const maxVal = Math.max(pGoal, ...week.map((d) => d.protein), 1);

  return (
    <>
      <section className="expanded__card pe__hero">
        <ProgressRing size={150} strokeWidth={13} fraction={frac(totals.protein, pGoal)} color={PROTEIN}>
          <b className="pe__ring-value">{r0(totals.protein)}</b>
          <span className="pw__ring-sub">of {r0(pGoal)} g</span>
        </ProgressRing>
        <span className="muted">{toGo > 0 ? `${toGo} g to go` : `${Math.abs(toGo)} g over goal`}</span>
        <button type="button" className="expanded__primary pe__log" onClick={onLog}>
          Log food
        </button>
      </section>

      <section className="expanded__card">
        <Bar
          label="Calories"
          text={calorieGoal ? `${r0(totals.calories).toLocaleString()} / ${r0(calorieGoal).toLocaleString()} kcal` : `${r0(totals.calories).toLocaleString()} kcal`}
          fraction={frac(totals.calories, calorieGoal)}
          color={CAL}
        />
        <Bar label="Carbs" text={`${r0(totals.carbs)} / ${r0(goals.carbsGoalG)} g`} fraction={frac(totals.carbs, goals.carbsGoalG)} color={CARBS} />
        <Bar label="Fat" text={`${r0(totals.fat)} / ${r0(goals.fatGoalG)} g`} fraction={frac(totals.fat, goals.fatGoalG)} color={FAT} />
        <p className="muted expanded__hint pe__note">
          {calorieGoal && avgLbs
            ? `Calorie target is your estimated maintenance: Mifflin-St Jeor using your 7-day average weight of ${avgLbs} lb.`
            : "Set up your calorie target to see calories against your estimated maintenance."}
        </p>
      </section>

      <section className="expanded__card">
        <div className="expanded__row">
          <h3>Protein by meal</h3>
          <span className="muted">{r0(totals.protein)} g</span>
        </div>
        {byMeal.map((m) => (
          <div key={m.label} className="expanded__row">
            <span>{m.label}</span>
            <span className={m.g > 0 ? "" : "muted"}>{m.g > 0 ? `${r0(m.g)} g` : "–"}</span>
          </div>
        ))}
        {sources.length > 0 && (
          <div className="dh__section">
            <span className="muted">Biggest sources</span>
            {sources.map((e) => (
              <div key={e.id} className="expanded__row">
                <span>{e.recipeName}</span>
                <span>{r0(proteinOf(e))} g</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="expanded__card">
        <div className="expanded__row">
          <h3>Last 7 days</h3>
          <span className="muted">{loggedDays.length > 0 ? `avg ${r0(avg)} g` : "No days logged"}</span>
        </div>
        <div className="pe__chart" aria-label="Protein for the last seven days">
          <span className="pe__goal" style={{ bottom: `${(pGoal / maxVal) * 100}%` }} />
          {week.map((d) => (
            <div key={d.date} className="pe__col">
              <i className={d.date === date ? "pe__bar pe__bar--sel" : "pe__bar"} style={{ height: `${(d.protein / maxVal) * 100}%` }} />
            </div>
          ))}
        </div>
        <div className="expanded__row muted pe__axis">
          <span>{new Date(`${week[0].date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
          <span>Goal {r0(pGoal)} g</span>
          <span>{date === todayISO() ? "Today" : new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span>
        </div>
      </section>

      <section className="expanded__card">
        <button type="button" className="expanded__row expanded__linkrow" onClick={onGoals}>
          <span>Edit protein, carb and fat goals</span>
          <span className="muted">›</span>
        </button>
        <button type="button" className="expanded__row expanded__linkrow" onClick={onTdee}>
          <span>Calorie target settings</span>
          <span className="muted">›</span>
        </button>
      </section>
    </>
  );
}
