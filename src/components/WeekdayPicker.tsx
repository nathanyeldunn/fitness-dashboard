import { WEEKDAY_LABELS } from "../lib/weekdays";

/** Click order is preserved (not sorted) — it's the priority order used to fill weeks with fewer rest days. */
function toggleWeekday(list: number[], day: number): number[] {
  return list.includes(day) ? list.filter((d) => d !== day) : [...list, day];
}

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="weekday-picker">
      <div className="weekday-picker__buttons">
        {WEEKDAY_LABELS.map((label, i) => (
          <button
            type="button"
            key={label}
            className={value.includes(i) ? "weekday-picker__day weekday-picker__day--active" : "weekday-picker__day"}
            onClick={() => onChange(toggleWeekday(value, i))}
          >
            {label}
          </button>
        ))}
      </div>
      {value.length > 0 && (
        <p className="weekday-picker__priority muted">
          Priority: {value.map((d) => WEEKDAY_LABELS[d]).join(" → ")} — weeks with fewer rest days use only the
          highest-priority ones.
        </p>
      )}
    </div>
  );
}
