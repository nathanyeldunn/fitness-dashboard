import { useEffect, useState } from "react";
import { getCalendarSettings, setDefaultRestWeekdays } from "../lib/db/calendar";
import { WeekdayPicker } from "./WeekdayPicker";

export function ManageRestDays() {
  const [restWeekdays, setRestWeekdaysState] = useState<number[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    void getCalendarSettings().then((s) => {
      setRestWeekdaysState(s.defaultRestWeekdays);
      setLoaded(true);
    });
  }, []);

  async function handleSave() {
    await setDefaultRestWeekdays(restWeekdays);
  }

  if (!loaded) return null;

  return (
    <div className="calendar-view__panel">
      <p className="muted">
        Default rest days apply to any newly scheduled plan that doesn't pin its own rest days.
      </p>
      <WeekdayPicker value={restWeekdays} onChange={setRestWeekdaysState} />
      <button type="button" onClick={() => void handleSave()}>
        Save default
      </button>
    </div>
  );
}
