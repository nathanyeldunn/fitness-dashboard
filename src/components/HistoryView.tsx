import { useEffect, useState } from "react";
import { getWorkoutHistory, type WorkoutHistoryEntry } from "../lib/db/workoutHistory";
import { PageHeader } from "./PageHeader";

interface Props {
  onOpenSettings: () => void;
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

export function HistoryView({ onOpenSettings, onOpenWorkout }: Props) {
  const [entries, setEntries] = useState<WorkoutHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className="history-view">
      <PageHeader title="History" subtitle="Every finished workout, most recent first" onOpenSettings={onOpenSettings} />

      {loading && <p className="muted">Loading…</p>}
      {!loading && entries.length === 0 && <p className="muted">No finished workouts yet — logged and finished workouts show up here.</p>}

      <div className="history-view__list">
        {entries.map((entry) => (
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
