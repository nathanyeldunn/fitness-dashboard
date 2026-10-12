import { useEffect, useState } from "react";
import { getWorkoutHistory, type WorkoutHistoryEntry } from "../lib/db/workoutHistory";

type SourceFilter = "all" | "plan" | "scratch" | "template";

const FILTERS: { key: SourceFilter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "plan", label: "Plan" },
  { key: "scratch", label: "From scratch" },
  { key: "template", label: "From template" },
];

interface Props {
  onOpenWorkout: (entry: { dayId: string | null; customWorkoutId: string | null }) => void;
}

function formatDateShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function sourceOf(e: WorkoutHistoryEntry): Exclude<SourceFilter, "all"> {
  if (e.dayId !== null) return "plan";
  return e.templateName ? "template" : "scratch";
}

function badgeLabel(e: WorkoutHistoryEntry): string {
  const source = sourceOf(e);
  return source === "plan" ? "Plan" : source === "template" ? e.templateName ?? "Template" : "From scratch";
}

export function WorkoutHistoryTab({ onOpenWorkout }: Props) {
  const [entries, setEntries] = useState<WorkoutHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<SourceFilter>("all");

  useEffect(() => {
    let cancelled = false;
    void getWorkoutHistory().then((result) => {
      if (!cancelled) {
        setEntries(result);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const visible = entries.filter((e) => filter === "all" || sourceOf(e) === filter);

  return (
    <div className="history-view">
      <div className="history-view__filters" role="group" aria-label="Filter by source">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="btn-toggle btn-toggle--sm"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && <p className="muted">Loading…</p>}
      {!loading && entries.length === 0 && <p className="muted">No finished workouts yet — logged and finished workouts show up here.</p>}
      {!loading && entries.length > 0 && visible.length === 0 && <p className="muted">No workouts match this filter.</p>}

      <div className="history-view__list">
        {visible.map((entry) => (
          <button
            key={entry.dayId ?? entry.customWorkoutId}
            type="button"
            className="history-row"
            onClick={() => onOpenWorkout({ dayId: entry.dayId, customWorkoutId: entry.customWorkoutId })}
          >
            <div className="history-row__top">
              <span className="history-row__title">{entry.title}</span>
              <span className="muted">{formatDateShort(entry.date)}</span>
            </div>
            <div className="history-row__stats">
              <span className="badge">{badgeLabel(entry)}</span>
              <span>{formatDuration(entry.durationMs)}</span>
              <span>{Math.round(entry.volumeLoad).toLocaleString()} lbs volume</span>
              {entry.prCount > 0 && <span className="badge">{entry.prCount} PR{entry.prCount === 1 ? "" : "s"}</span>}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
