import { useCallback, useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import {
  countTaken,
  getSupplementLogEntriesForDate,
  getSupplements,
  setAllSupplementsTaken,
  setSupplementTaken,
} from "../../lib/db/supplements";
import type { SupplementLogEntryRecord, SupplementRecord } from "../../lib/db/schema";
import { emitHomeDataChanged, subscribeHomeData } from "./dataBus";
import type { WidgetDefinition, WidgetRenderProps } from "./types";

/**
 * Items you've unchecked before flipping the toggle on ("skipped today"). Kept per day on this device so the
 * toggle can commit "I took the checked ones" without losing which were skipped; once the toggle is on, the
 * logged entries are the source of truth.
 */
const skipKey = (date: string) => `home.supplements.skipped.${date}`;
export function readSkipped(date: string): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(skipKey(date)) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
export function writeSkipped(date: string, ids: Set<string>) {
  try {
    localStorage.setItem(skipKey(date), JSON.stringify([...ids]));
  } catch {
    /* storage unavailable: skips just won't persist across reloads */
  }
}

interface State {
  saved: SupplementRecord[];
  entries: SupplementLogEntryRecord[];
  skipped: Set<string>;
}

function Supplements({ size }: WidgetRenderProps) {
  const [state, setState] = useState<State | null>(null);
  const today = todayISO();

  const load = useCallback(async () => {
    const [saved, entries] = await Promise.all([getSupplements(), getSupplementLogEntriesForDate(today)]);
    setState({ saved, entries, skipped: readSkipped(today) });
  }, [today]);

  useEffect(() => {
    void load();
    return subscribeHomeData(() => void load());
  }, [load]);

  if (!state) return null;
  const { saved, entries, skipped } = state;
  const total = saved.length;
  const taken = countTaken(saved, entries);
  // The toggle is "I took my supplements": on as soon as anything is logged, even if some items were skipped.
  const on = taken > 0;
  const takenIds = new Set(entries.map((e) => e.supplementId));
  const isChecked = (id: string) => (on ? takenIds.has(id) : !skipped.has(id));
  const checkedCount = saved.filter((s) => isChecked(s.id)).length;
  const summary = total === 0 ? "None saved" : on ? `${taken} of ${total}` : checkedCount < total ? `${checkedCount} of ${total} selected` : "Not taken";

  async function toggleAll() {
    if (on) {
      // Turning off keeps what was checked as the draft, so flipping back on restores it.
      writeSkipped(today, new Set(saved.filter((s) => !takenIds.has(s.id)).map((s) => s.id)));
      await setAllSupplementsTaken(today, false);
    } else {
      await setAllSupplementsTaken(today, true, skipped);
    }
    emitHomeDataChanged();
  }
  async function toggleOne(s: SupplementRecord) {
    const next = !isChecked(s.id);
    if (on) {
      await setSupplementTaken(s, today, next);
    } else {
      const draft = new Set(skipped);
      if (next) draft.delete(s.id);
      else draft.add(s.id);
      writeSkipped(today, draft);
    }
    emitHomeDataChanged();
  }

  const toggle = (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Took my supplements"
      className={`sw__toggle${on ? " sw__toggle--on" : ""}`}
      onClick={() => void toggleAll()}
    />
  );
  const eyebrow = <span className="pw__label">Supplements</span>;

  if (size === "small") {
    return (
      <div className="pw">
        {eyebrow}
        <span className="sw__state">
          {total === 0 ? "None saved" : !on ? "Not taken" : taken === total ? "All taken" : `${taken} of ${total}`}
        </span>
        {total > 0 && <span className="pw__label">{on ? summary : checkedCount < total ? summary : "Took my supplements"}</span>}
        {total > 0 && <div className="sw__foot">{toggle}</div>}
      </div>
    );
  }

  if (size === "medium") {
    return (
      <div className="pw">
        <div className="fw__head">
          {eyebrow}
          <span className="pw__label">{summary}</span>
        </div>
        {total === 0 ? (
          <span className="pw__none sw__empty">Tap to add supplements</span>
        ) : (
          <>
            <div className="sw__row">
              <span className="sw__title">Took my supplements</span>
              {toggle}
            </div>
            <div className="pw__label sw__names">{saved.map((s) => s.name).join(" · ")}</div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="pw">
      <div className="fw__head">
        {eyebrow}
        <span className="pw__label">{summary}</span>
      </div>
      {total === 0 ? (
        <span className="pw__none sw__empty">Tap to add supplements</span>
      ) : (
        <>
          <div className="sw__row">
            <span className="sw__title">Took my supplements</span>
            {toggle}
          </div>
          <span className="pw__label sw__hint">Uncheck anything you skipped</span>
          <ul className="sw__list">
            {saved.map((s) => {
              const checked = isChecked(s.id);
              return (
                <li key={s.id}>
                  <button type="button" className="sw__item" aria-pressed={checked} onClick={() => void toggleOne(s)}>
                    <i className={`sw__check${checked ? " sw__check--on" : ""}`} />
                    <span>{s.name}</span>
                    {!checked && <span className="pw__label sw__skipped">skipped</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

export const supplementsWidget: WidgetDefinition = {
  id: "supplements",
  title: "Supplements",
  description: "One toggle for \"took my supplements\", with a per-item list to uncheck what you skipped.",
  sizes: ["small", "medium", "large"],
  defaultSize: "small",
  category: "Nutrition",
  route: "expand-supplements",
  render: (props) => <Supplements {...props} />,
};
