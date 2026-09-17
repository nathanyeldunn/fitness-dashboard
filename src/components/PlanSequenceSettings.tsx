import { useEffect, useState } from "react";
import { getReorderableSchedules, recomputeChainedDates, setScheduleOrder, type ReorderableSchedule } from "../lib/db/calendar";

function formatDateShort(dateISO: string): string {
  return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Reorder not-yet-started, unlogged plans and re-chain their dates back to
 * back (Phase D3) — the "lightweight" option: this just rewrites each
 * plan's stored startDate once per reorder, it doesn't make dates an
 * ongoing derived value. The first plan in the list keeps whatever start
 * date it already had; everything after it is recomputed to start the day
 * after the previous plan's end.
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
      await recomputeChainedDates(ids);
    } finally {
      await refresh();
      setSaving(false);
    }
  }

  if (!items) return null;

  return (
    <div className="plan-sequence">
      <p className="muted">
        Only plans that haven't started yet (no logged sets, start date still ahead) show up here. The first plan's
        date is yours to set — reordering rewrites every plan after it to start right after the previous one ends.
      </p>
      {items.length < 2 ? (
        <p className="muted">Need at least two upcoming, not-yet-started plans to reorder.</p>
      ) : (
        <div className="plan-sequence__list">
          {items.map((item, index) => (
            <div className="plan-sequence__row" key={item.schedule.id}>
              <div className="plan-sequence__info">
                <span className="plan-sequence__name">{item.planName}</span>
                <span className="muted">
                  {formatDateShort(item.startDate)} – {formatDateShort(item.endDate)}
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
