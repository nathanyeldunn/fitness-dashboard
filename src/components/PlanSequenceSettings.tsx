import { useEffect, useState } from "react";
import { getReorderableSchedules, setScheduleOrder, type ReorderableSchedule } from "../lib/db/calendar";

/**
 * Reorder queued plans that haven't been started. The first plan in the list
 * is the one whose days come up next; each plan starts once the one before it
 * is finished.
 */
export function PlanSequenceSettings() {
  const [items, setItems] = useState<ReorderableSchedule[] | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    setItems(await getReorderableSchedules());
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function move(index: number, direction: -1 | 1) {
    if (!items) return;
    const target = index + direction;
    if (target < 0 || target >= items.length) return;

    const next = [...items];
    [next[index], next[target]] = [next[target], next[index]];
    setItems(next);
    setSaving(true);
    try {
      const ids = next.map((r) => r.schedule.id);
      await setScheduleOrder(ids);
    } finally {
      await refresh();
      setSaving(false);
    }
  }

  if (!items) return null;

  return (
    <div className="plan-sequence">
      <p className="muted">
        Only plans that haven't been started (no logged sets) show up here. Plans run in this order — the top one
        supplies your next workouts, and the next starts when it's finished.
      </p>
      {items.length < 2 ? (
        <p className="muted">Need at least two queued, not-yet-started plans to reorder.</p>
      ) : (
        <div className="plan-sequence__list">
          {items.map((item, index) => (
            <div className="plan-sequence__row" key={item.schedule.id}>
              <div className="plan-sequence__info">
                <span className="plan-sequence__name">{item.planName}</span>
                <span className="muted">
                  {item.dayCount} training {item.dayCount === 1 ? "day" : "days"}
                </span>
              </div>
              <div className="plan-sequence__controls">
                <button type="button" disabled={saving || index === 0} onClick={() => void move(index, -1)} aria-label="Move earlier">
                  ↑
                </button>
                <button
                  type="button"
                  disabled={saving || index === items.length - 1}
                  onClick={() => void move(index, 1)}
                  aria-label="Move later"
                >
                  ↓
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
