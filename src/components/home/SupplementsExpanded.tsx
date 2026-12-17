import { useCallback, useEffect, useState } from "react";
import { todayISO } from "../../lib/dateUtils";
import type { SupplementLogEntryRecord, SupplementRecord } from "../../lib/db/schema";
import {
  addAndLogSupplement,
  countTaken,
  deleteSupplementLogEntry,
  getSupplementLogEntriesForDate,
  getSupplements,
  setAllSupplementsTaken,
  setSupplementTaken,
} from "../../lib/db/supplements";
import type { MicroAmounts } from "../../lib/micronutrients";
import { MicroAmountsEditor } from "../MicroAmountsEditor";
import { Sheet } from "../Sheet";
import { SupplementManager } from "../SupplementManager";
import { DateStepper } from "./DateStepper";
import { useEmbeddedDate } from "./embedded";
import { ExpandedShell } from "./ExpandedShell";
import { emitHomeDataChanged } from "./dataBus";
import { readSkipped, writeSkipped } from "./SupplementsWidget";

/** Expanded view of the Supplements widget: the daily toggle and per-item checks for any day, plus adding and managing the list. */
export function SupplementsExpanded({ onBack }: { onBack: () => void }) {
  const embeddedDate = useEmbeddedDate();
  const [date, setDate] = useState(embeddedDate ?? todayISO());
  const [saved, setSaved] = useState<SupplementRecord[]>([]);
  const [entries, setEntries] = useState<SupplementLogEntryRecord[]>([]);
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const [addOpen, setAddOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [name, setName] = useState("");
  const [dose, setDose] = useState("");
  const [micros, setMicros] = useState<MicroAmounts>({});
  const [showMicros, setShowMicros] = useState(false);

  const load = useCallback(async () => {
    const [s, e] = await Promise.all([getSupplements(), getSupplementLogEntriesForDate(date)]);
    setSaved(s);
    setEntries(e);
    setSkipped(readSkipped(date));
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const savedIds = new Set(saved.map((s) => s.id));
  const takenIds = new Set(entries.map((e) => e.supplementId));
  const taken = countTaken(saved, entries);
  const on = taken > 0;
  const total = saved.length;
  const isChecked = (id: string) => (on ? takenIds.has(id) : !skipped.has(id));
  const checkedCount = saved.filter((s) => isChecked(s.id)).length;
  const others = entries.filter((e) => !e.supplementId || !savedIds.has(e.supplementId));

  async function changed() {
    emitHomeDataChanged();
    await load();
  }
  async function toggleAll() {
    if (on) {
      writeSkipped(date, new Set(saved.filter((s) => !takenIds.has(s.id)).map((s) => s.id)));
      await setAllSupplementsTaken(date, false);
    } else {
      await setAllSupplementsTaken(date, true, skipped);
    }
    await changed();
  }
  async function toggleOne(s: SupplementRecord) {
    const next = !isChecked(s.id);
    if (on) await setSupplementTaken(s, date, next);
    else {
      const draft = new Set(skipped);
      if (next) draft.delete(s.id);
      else draft.add(s.id);
      writeSkipped(date, draft);
    }
    await changed();
  }
  async function saveNew() {
    const trimmed = name.trim();
    if (!trimmed) return;
    await addAndLogSupplement(trimmed, dose.trim(), date, micros);
    closeAdd();
    await changed();
  }
  function closeAdd() {
    setAddOpen(false);
    setName("");
    setDose("");
    setMicros({});
    setShowMicros(false);
  }

  const status = total === 0 ? "No supplements saved" : on ? `${taken} of ${total} taken` : checkedCount < total ? `${checkedCount} of ${total} selected` : "Not taken";

  return (
    <ExpandedShell title="Supplements" onBack={onBack}>
      <div className="expanded__body">
        <DateStepper date={date} onChange={setDate} />

        <section className="expanded__card">
          <div className="expanded__row">
            <div>
              <div>Took my supplements</div>
              <span className="muted">{status}</span>
            </div>
            {total > 0 && (
              <button type="button" role="switch" aria-checked={on} aria-label="Took my supplements" className={`sw__toggle${on ? " sw__toggle--on" : ""}`} onClick={() => void toggleAll()} />
            )}
          </div>
        </section>

        {total > 0 && (
          <section className="expanded__card">
            <span className="muted">Uncheck anything you skipped</span>
            <ul className="sw__list">
              {saved.map((s) => {
                const checked = isChecked(s.id);
                return (
                  <li key={s.id}>
                    <button type="button" className="sw__item" aria-pressed={checked} onClick={() => void toggleOne(s)}>
                      <i className={`sw__check${checked ? " sw__check--on" : ""}`} />
                      <span>{s.name}</span>
                      <span className="pw__label sw__skipped" style={{ marginLeft: "auto" }}>
                        {!checked ? "skipped" : s.doseLabel}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {others.length > 0 && (
          <section className="expanded__card">
            <span className="muted">Other doses logged</span>
            {others.map((e) => (
              <div key={e.id} className="expanded__row">
                <span>
                  {e.name}
                  {e.doseLabel && <span className="muted"> · {e.doseLabel}</span>}
                </span>
                <button
                  type="button"
                  className="link-button lf__remove"
                  onClick={() => void deleteSupplementLogEntry(e.id).then(changed)}
                >
                  Remove
                </button>
              </div>
            ))}
          </section>
        )}

        <section className="expanded__card">
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => setAddOpen(true)}>
            <span>Add a supplement</span>
            <span className="muted">›</span>
          </button>
          <button type="button" className="expanded__row expanded__linkrow" onClick={() => setManageOpen(true)}>
            <span>Manage list</span>
            <span className="muted">›</span>
          </button>
        </section>
      </div>

      {addOpen && (
        <Sheet onClose={closeAdd}>
          <div className="progressive-overload-sheet__header">
            <h2>Add supplement</h2>
            <button type="button" className="link-button" onClick={closeAdd}>
              Cancel
            </button>
          </div>
          <div className="recipe-form">
            <label className="calendar-view__field">
              Name
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Creatine" />
            </label>
            <label className="calendar-view__field">
              Dose (optional)
              <input value={dose} onChange={(e) => setDose(e.target.value)} placeholder="e.g. 5g" />
            </label>
            <button type="button" className="link-button" onClick={() => setShowMicros((v) => !v)}>
              {showMicros ? "Hide nutrients" : "+ Nutrients in one dose (optional)"}
            </button>
            {showMicros && <MicroAmountsEditor value={micros} onChange={setMicros} />}
            <span className="muted">Saved to your list and logged for this day.</span>
            <button type="button" className="expanded__primary" onClick={() => void saveNew()} disabled={!name.trim()}>
              Save and log
            </button>
          </div>
        </Sheet>
      )}

      {manageOpen && (
        <Sheet
          onClose={() => {
            setManageOpen(false);
            void changed();
          }}
        >
          <div className="progressive-overload-sheet__header">
            <h2>Manage list</h2>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setManageOpen(false);
                void changed();
              }}
            >
              Done
            </button>
          </div>
          <SupplementManager onChanged={() => void changed()} />
        </Sheet>
      )}
    </ExpandedShell>
  );
}
