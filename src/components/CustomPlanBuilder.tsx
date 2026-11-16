import { useEffect, useState } from "react";
import {
  cloneBlock,
  countBlockWeeks,
  countTrainingDays,
  getCustomPlans,
  getEditBlocker,
  newBlock,
  newWeek,
  saveCustomPlan,
} from "../lib/db/customPlans";
import type { CustomPlanBlock, CustomPlanRecord, CustomPlanSlot } from "../lib/db/schema";
import { PlanSlotPicker } from "./PlanSlotPicker";

interface Props {
  /** Called after a plan is saved so the Plans list can show it. */
  onSaved: (planName: string) => void;
}

const MAX_WEEKS = 12;
const MAX_REPEAT = 52;

function Stepper({ value, min, max, onChange, label }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string }) {
  return (
    <span className="custom-plan__stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <span>{value}</span>
      <button type="button" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}

interface Editing {
  record: CustomPlanRecord | null;
  name: string;
  blocks: CustomPlanBlock[];
}

/** The "Custom plan" pill: list of saved custom plans and the block-based editor. */
export function CustomPlanBuilder({ onSaved }: Props) {
  const [plans, setPlans] = useState<CustomPlanRecord[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [picking, setPicking] = useState<{ block: number; week: number; day: number | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function refresh() {
    setPlans(await getCustomPlans());
  }
  useEffect(() => {
    void refresh();
  }, []);

  async function startEdit(record: CustomPlanRecord) {
    const blocker = await getEditBlocker(record.planId);
    if (blocker) {
      setNotice(blocker);
      return;
    }
    setNotice(null);
    setEditing({ record, name: record.name, blocks: structuredClone(record.blocks) });
  }

  function startNew() {
    setNotice(null);
    setEditing({ record: null, name: "", blocks: [newBlock("Block 1")] });
  }

  function updateBlock(index: number, fn: (b: CustomPlanBlock) => CustomPlanBlock) {
    setEditing((e) => e && { ...e, blocks: e.blocks.map((b, i) => (i === index ? fn(b) : b)) });
  }

  function setWeekCount(index: number, count: number) {
    updateBlock(index, (b) => {
      const weeks = b.weeks.slice(0, count);
      // A new week starts as a copy of the one before it — usually a small tweak from there.
      while (weeks.length < count) weeks.push(structuredClone(weeks[weeks.length - 1] ?? newWeek()));
      return { ...b, weeks };
    });
  }

  function moveBlock(index: number, dir: -1 | 1) {
    setEditing((e) => {
      if (!e) return e;
      const target = index + dir;
      if (target < 0 || target >= e.blocks.length) return e;
      const blocks = [...e.blocks];
      [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
      return { ...e, blocks };
    });
  }

  function placeSlot(slot: CustomPlanSlot) {
    if (!picking) return;
    const { block, week, day } = picking;
    if (day === null) return;
    updateBlock(block, (b) => ({
      ...b,
      weeks: b.weeks.map((w, wi) => (wi === week ? w.map((s, di) => (di === day ? slot : s)) : w)),
    }));
    setPicking(null);
  }

  function placeWeek(slots: CustomPlanSlot[], truncated: boolean) {
    if (!picking) return;
    const { block, week } = picking;
    updateBlock(block, (b) => ({ ...b, weeks: b.weeks.map((w, wi) => (wi === week ? slots : w)) }));
    setNotice(truncated ? "That week had more than 7 days, so the extra days at the end were left out." : null);
    setPicking(null);
  }

  async function handleSave() {
    if (!editing || saving) return;
    setSaving(true);
    try {
      const name = editing.name.trim() || "Custom plan";
      await saveCustomPlan(name, editing.blocks, editing.record ?? undefined);
      setEditing(null);
      await refresh();
      onSaved(name);
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="custom-plan">
        {notice && <p className="error">{notice}</p>}
        <button type="button" className="primary" onClick={startNew}>
          New custom plan
        </button>
        {plans.length === 0 && (
          <p className="muted">
            String saved templates (and days from imported plans) together into blocks of weeks. Saved plans show up in the plan list, where you schedule them like any imported plan.
          </p>
        )}
        <ul className="templates-tab__list">
          {plans.map((p) => (
            <li key={p.id} className="template-row">
              <div className="template-row__top">
                <span className="history-row__title">{p.name}</span>
                <span className="muted">
                  {countBlockWeeks(p.blocks)} weeks · {countTrainingDays(p.blocks)} workouts
                </span>
              </div>
              <div className="template-row__actions">
                <button type="button" className="link-button" onClick={() => void startEdit(p)}>
                  Edit
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const totalWeeks = countBlockWeeks(editing.blocks);
  return (
    <div className="custom-plan">
      <label className="calendar-view__field">
        Plan name
        <input value={editing.name} placeholder="Custom plan" onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
      </label>
      {notice && <p className="error">{notice}</p>}
      <p className="muted">
        {totalWeeks} weeks · {countTrainingDays(editing.blocks)} workouts. Day 1 lands on the start date you pick when scheduling. Templates are copied in, so later template edits don't change this plan.
      </p>

      {editing.blocks.map((block, bi) => (
        <div className="calendar-view__panel custom-plan__block" key={block.id}>
          <input
            className="custom-plan__block-name"
            aria-label="Block name"
            value={block.name}
            onChange={(e) => updateBlock(bi, (b) => ({ ...b, name: e.target.value }))}
          />
          <div className="custom-plan__row">
            <span>Weeks in block</span>
            <Stepper label="weeks in block" value={block.weeks.length} min={1} max={MAX_WEEKS} onChange={(v) => setWeekCount(bi, v)} />
          </div>
          <div className="custom-plan__row">
            <span>Repeat block ×</span>
            <Stepper label="repeats" value={block.repeat} min={1} max={MAX_REPEAT} onChange={(v) => updateBlock(bi, (b) => ({ ...b, repeat: v }))} />
          </div>

          {block.weeks.map((week, wi) => (
            <details key={wi} open={wi === 0}>
              <summary>Week {wi + 1} of block</summary>
              <button type="button" className="link-button" onClick={() => setPicking({ block: bi, week: wi, day: null })}>
                Fill week from imported plan…
              </button>
              {week.map((slot, di) => (
                <button type="button" className="list-row" key={di} onClick={() => setPicking({ block: bi, week: wi, day: di })}>
                  <span className="list-row__l">
                    <span className="muted">Day {di + 1}</span>
                    <span>{slot.kind === "rest" ? "Rest" : slot.label}</span>
                  </span>
                  {slot.kind === "workout" && <span className="muted">{slot.exercises.length} ex</span>}
                </button>
              ))}
            </details>
          ))}

          <div className="template-row__actions">
            <button type="button" className="link-button" onClick={() => setEditing({ ...editing, blocks: [...editing.blocks.slice(0, bi + 1), cloneBlock(block), ...editing.blocks.slice(bi + 1)] })}>
              Duplicate
            </button>
            <button type="button" className="link-button" disabled={bi === 0} onClick={() => moveBlock(bi, -1)}>
              Move up
            </button>
            <button type="button" className="link-button" disabled={bi === editing.blocks.length - 1} onClick={() => moveBlock(bi, 1)}>
              Move down
            </button>
            <button
              type="button"
              className="link-button"
              disabled={editing.blocks.length === 1}
              onClick={() => setEditing({ ...editing, blocks: editing.blocks.filter((_, i) => i !== bi) })}
            >
              Delete
            </button>
          </div>
        </div>
      ))}

      <button type="button" className="btn-toggle btn-toggle--sm" onClick={() => setEditing({ ...editing, blocks: [...editing.blocks, newBlock(`Block ${editing.blocks.length + 1}`)] })}>
        + Add block
      </button>

      <div className="template-row__actions">
        <button type="button" className="primary" disabled={saving || countTrainingDays(editing.blocks) === 0} onClick={() => void handleSave()}>
          {saving ? "Saving…" : "Save plan"}
        </button>
        <button type="button" className="link-button" onClick={() => setEditing(null)}>
          Cancel
        </button>
      </div>

      {picking && (
        <PlanSlotPicker
          title={`${editing.blocks[picking.block].name} · Week ${picking.week + 1}${picking.day === null ? "" : ` · Day ${picking.day + 1}`}`}
          mode={picking.day === null ? "week" : "day"}
          onPick={placeSlot}
          onPickWeek={placeWeek}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
