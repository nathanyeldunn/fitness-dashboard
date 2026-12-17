import type { WorkoutsTab } from "../components/WorkoutsView";
import { todayISO } from "../lib/dateUtils";
import { useDbData } from "../timeline/useDbData";
import { Insights } from "./Insights";
import { loadTrainingSummary } from "./trainingData";
import "./training.css";

interface Props {
  onOpenScreen: (id: "weekly-volume" | "weekly-training" | "streak" | "today-workout") => void;
  onOpenLibrary: (tab: WorkoutsTab) => void;
}

const LIBRARY: { tab: WorkoutsTab; label: string; detail: string }[] = [
  { tab: "workouts", label: "History", detail: "Every finished workout" },
  { tab: "exercises", label: "Exercises", detail: "Records and progress by lift" },
  { tab: "templates", label: "Templates", detail: "Saved workouts to reuse" },
  { tab: "plans", label: "Plans", detail: "Import, build and schedule" },
];

const fmt = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

function duration(ms: number | null): string {
  if (ms === null) return "—";
  const mins = Math.round(ms / 60000);
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

export function TrainingScreen({ onOpenScreen, onOpenLibrary }: Props) {
  const today = todayISO();
  const summary = useDbData(`summary:${today}`, () => loadTrainingSummary(today));

  const maxTonnage = summary ? Math.max(1, ...summary.tonnageByWeek) : 1;
  const points = summary?.tonnageByWeek.map((t, i, all) => `${(i / (all.length - 1)) * 100},${28 - (t / maxTonnage) * 26}`).join(" ");

  return (
    <div className="training">
      <p className="tl-eyebrow tr-eyebrow">Training</p>

      {summary && (
        <section className="tr-card">
          <p className="tr-card__head">
            <span className="tl-eyebrow">This week</span>
            <span className="muted">
              {fmt(summary.start)} – {fmt(summary.end)}
            </span>
          </p>
          <button type="button" className="tr-row" onClick={() => onOpenScreen("weekly-training")}>
            <span>
              <b className="tr-big">
                {summary.week.done} of {summary.week.target} sessions
              </b>
            </span>
            <span className="muted">›</span>
          </button>
          <button type="button" className="tr-row" onClick={() => onOpenScreen("weekly-volume")}>
            <span>
              <span>
                <b className="tr-big tr-big--accent">{Math.round(summary.tonnage).toLocaleString()}</b> <span className="muted">lb volume</span>
              </span>
              <span className="muted">Last week: {Math.round(summary.lastTonnage).toLocaleString()} lb</span>
            </span>
            <svg className="tr-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-label="Volume trend, last 4 weeks">
              <polyline points={points} />
            </svg>
          </button>
          <div className="tr-stats">
            <span>
              <b>{summary.rest}</b>Rest
            </span>
            <span>
              <b>{duration(summary.avgDurationMs)}</b>Avg duration
            </span>
            <span>
              <b>{summary.recovery ?? "—"}</b>Avg recovery
            </span>
            <button type="button" onClick={() => onOpenScreen("streak")}>
              <b>{summary.streak.current} wk</b>Streak ›
            </button>
          </div>
        </section>
      )}

      <Insights onPlanWorkout={() => onOpenScreen("today-workout")} />

      <section className="tr-card">
        <p className="tl-eyebrow">Library</p>
        {LIBRARY.map((l) => (
          <button key={l.tab} type="button" className="tr-row" onClick={() => onOpenLibrary(l.tab)}>
            <span>
              <b>{l.label}</b>
              <span className="muted">{l.detail}</span>
            </span>
            <span className="muted">›</span>
          </button>
        ))}
      </section>
    </div>
  );
}
