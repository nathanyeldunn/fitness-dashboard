import { useState } from "react";
import { ExpandedShell } from "./home/ExpandedShell";
import { ExerciseHistoryTab } from "./ExerciseHistoryTab";
import { PlansTab } from "./PlansTab";
import { TemplatesTab } from "./TemplatesTab";
import { WorkoutHistoryTab } from "./WorkoutHistoryTab";

interface Props {
  onBack: () => void;
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
  /** Opens the from-scratch/template workout on this date in the logger. */
  onStartCustomWorkout: (date: string) => void;
  /** Sub-page to show first (from the side menu). */
  initialTab?: WorkoutsTab;
}

export type WorkoutsTab = "exercises" | "workouts" | "templates" | "plans";

const TABS: { key: WorkoutsTab; label: string }[] = [
  { key: "exercises", label: "Exercises" },
  { key: "workouts", label: "History" },
  { key: "templates", label: "Templates" },
  { key: "plans", label: "Plans" },
];

/** The Library: per-exercise history, finished-workout history, and saved templates, and plans. */
export function WorkoutsView({ onBack, onOpenWorkout, onStartCustomWorkout, initialTab = "workouts" }: Props) {
  const [tab, setTab] = useState<WorkoutsTab>(initialTab);

  return (
    <div className="workouts-view">
    <ExpandedShell title="Library" backLabel="Training" onBack={onBack}>
      <div className="workouts-view__tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            className="btn-toggle btn-toggle--sm"
            aria-selected={tab === t.key}
            aria-pressed={tab === t.key}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "exercises" && <ExerciseHistoryTab />}
      {tab === "workouts" && <WorkoutHistoryTab onOpenWorkout={onOpenWorkout} />}
      {tab === "plans" && <PlansTab />}
      {tab === "templates" && <TemplatesTab onStartWorkout={onStartCustomWorkout} />}
    </ExpandedShell>
    </div>
  );
}
