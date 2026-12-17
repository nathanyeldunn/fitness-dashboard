import { useEmbeddedDate } from "./embedded";
import { addDaysISO, todayISO } from "../../lib/dateUtils";

function label(date: string): string {
  const text = new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  const today = todayISO();
  if (date === today) return `Today · ${text}`;
  if (date === addDaysISO(today, -1)) return `Yesterday · ${text}`;
  return text;
}

/** Previous/next-day stepper shared by the nutrition expanded views. Can't go past today. */
export function DateStepper({ date, onChange }: { date: string; onChange: (date: string) => void }) {
  const embedded = useEmbeddedDate() !== null;
  const today = todayISO();
  if (embedded) return null;
  return (
    <div className="stepper">
      <button type="button" className="stepper__btn" aria-label="Previous day" onClick={() => onChange(addDaysISO(date, -1))}>
        ‹
      </button>
      <button type="button" className="stepper__label" onClick={() => onChange(today)} aria-label="Jump to today">
        {label(date)}
      </button>
      <button type="button" className="stepper__btn" aria-label="Next day" disabled={date >= today} onClick={() => onChange(addDaysISO(date, 1))}>
        ›
      </button>
    </div>
  );
}
