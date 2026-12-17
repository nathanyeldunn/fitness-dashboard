import { useState } from "react";
import { loadPrefs, move, savePrefs, SECTION_NAMES, type SectionPrefs, type TodaySectionId } from "../timeline/sectionPrefs";
import { todayState } from "../timeline/todayState";

const toggled = (list: TodaySectionId[], id: TodaySectionId) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function TodaySectionsSettings() {
  const [prefs, setPrefs] = useState(loadPrefs);

  function save(next: SectionPrefs) {
    savePrefs(next);
    todayState.open = new Set(next.open);
    setPrefs(next);
  }

  return (
    <>
      <p className="muted">Reorder, hide or start open the sections on Today.</p>
      {prefs.order.map((id, i) => (
        <div key={id} className="sections-row">
          <b>{SECTION_NAMES[id]}</b>
          <button type="button" className="btn-toggle btn-toggle--sm" aria-label={`Move ${SECTION_NAMES[id]} up`} disabled={i === 0} onClick={() => save({ ...prefs, order: move(prefs.order, id, -1) })}>
            ↑
          </button>
          <button type="button" className="btn-toggle btn-toggle--sm" aria-label={`Move ${SECTION_NAMES[id]} down`} disabled={i === prefs.order.length - 1} onClick={() => save({ ...prefs, order: move(prefs.order, id, 1) })}>
            ↓
          </button>
          <button type="button" className="btn-toggle btn-toggle--sm" aria-pressed={!prefs.hidden.includes(id)} onClick={() => save({ ...prefs, hidden: toggled(prefs.hidden, id) })}>
            {prefs.hidden.includes(id) ? "Hidden" : "Shown"}
          </button>
          <button type="button" className="btn-toggle btn-toggle--sm" aria-pressed={prefs.open.includes(id)} onClick={() => save({ ...prefs, open: toggled(prefs.open, id) })}>
            Open
          </button>
        </div>
      ))}
    </>
  );
}
