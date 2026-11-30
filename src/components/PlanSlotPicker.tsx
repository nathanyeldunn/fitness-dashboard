import { useEffect, useState } from "react";
import { db } from "../lib/db/database";
import {
  restSlot,
  slotFromImportedDay,
  slotFromTemplate,
  slotsFromImportedWeek,
} from "../lib/db/customPlans";
import { getTemplates, type TemplateListItem } from "../lib/db/templates";
import type {
  CustomPlanSlot,
  DayRecord,
  PlanRecord,
  WeekRecord,
} from "../lib/db/schema";
import { Sheet } from "./Sheet";

interface Props {
  title: string;
  onPick: (slot: CustomPlanSlot) => void;
  /** When set, imported weeks get a "Use whole week" button that fills all 7 days at once. */
  onPickWeek?: (slots: CustomPlanSlot[], truncated: boolean) => void;
  /** "week" hides templates/rest and only offers whole imported weeks. */
  mode?: "day" | "week";
  onClose: () => void;
}

type Source = "template" | "imported" | "rest";

/** Picks what goes in one day slot: a saved template, a day from an imported plan, or rest. Workouts are copied in as snapshots. */
export function PlanSlotPicker({
  title,
  onPick,
  onPickWeek,
  mode = "day",
  onClose,
}: Props) {
  const [source, setSource] = useState<Source>(
    mode === "week" ? "imported" : "template",
  );
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [planId, setPlanId] = useState<string | null>(null);
  const [weeks, setWeeks] = useState<WeekRecord[]>([]);
  const [days, setDays] = useState<DayRecord[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void getTemplates().then(setTemplates);
    void db.plans.orderBy("importedAt").reverse().toArray().then(setPlans);
  }, []);

  useEffect(() => {
    if (!planId) return;
    void (async () => {
      setWeeks(await db.weeks.where("planId").equals(planId).sortBy("order"));
      setDays((await db.days.where("planId").equals(planId).sortBy("order")).filter((d) => !d.archived));
    })();
  }, [planId]);

  async function pick(make: () => Promise<CustomPlanSlot> | CustomPlanSlot) {
    if (busy) return;
    setBusy(true);
    onPick(await make());
  }

  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>{title}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>

      {mode === "day" && (
        <div
          className="history-view__filters"
          role="group"
          aria-label="Slot source"
        >
          {(
            [
              ["template", "Template"],
              ["imported", "Imported day"],
              ["rest", "Rest"],
            ] as [Source, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="btn-toggle btn-toggle--sm"
              aria-pressed={source === key}
              onClick={() => setSource(key)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {source === "template" && (
        <ul className="templates-tab__list">
          {templates.length === 0 && (
            <li className="muted">No saved templates yet.</li>
          )}
          {templates.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                className="list-row"
                disabled={busy}
                onClick={() => void pick(() => slotFromTemplate(t.id, t.name))}
              >
                <span className="list-row__l">{t.name}</span>
                <span className="muted">
                  {t.exerciseCount} exercise{t.exerciseCount === 1 ? "" : "s"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {source === "imported" && !planId && (
        <ul className="templates-tab__list">
          {plans.length === 0 && (
            <li className="muted">No imported plans yet.</li>
          )}
          {plans.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="list-row"
                onClick={() => setPlanId(p.id)}
              >
                <span className="list-row__l">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {source === "imported" && planId && (
        <>
          <button
            type="button"
            className="link-button"
            onClick={() => setPlanId(null)}
          >
            ← All plans
          </button>
          {weeks.map((w) => {
            const allWeekDays = days.filter((d) => d.weekId === w.id);
            const weekDays = allWeekDays.filter((d) => d.kind === "training");
            if (weekDays.length === 0) return null;
            return (
              <div key={w.id}>
                <p className="settings-view__section-label">{w.label}</p>
                {mode === "week" && onPickWeek && (
                  <button
                    type="button"
                    className="btn-toggle btn-toggle--sm"
                    disabled={busy}
                    onClick={() =>
                      void (async () => {
                        if (busy) return;
                        setBusy(true);
                        const { slots, truncated } =
                          await slotsFromImportedWeek(w.id);
                        onPickWeek(slots, truncated);
                      })()
                    }
                  >
                    Use whole week ({weekDays.length} workouts)
                  </button>
                )}
                {mode === "day" && (
                  <ul className="templates-tab__list">
                    {weekDays.map((d) => (
                      <li key={d.id}>
                        <button
                          type="button"
                          className="list-row"
                          disabled={busy}
                          onClick={() =>
                            void pick(() => slotFromImportedDay(d.id, d.label))
                          }
                        >
                          <span className="list-row__l">{d.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </>
      )}

      {source === "rest" && (
        <button
          type="button"
          className="primary"
          onClick={() => onPick(restSlot())}
        >
          Set as rest day
        </button>
      )}
    </Sheet>
  );
}
