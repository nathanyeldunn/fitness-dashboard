import { useState } from "react";
import { Sheet } from "./Sheet";
import { clearMuscleTag, saveMuscleTag, type MuscleSnapshot } from "../lib/db/muscleData";
import { ALL_SUBS, GROUP_ORDER, MUSCLE_GROUPS, SUB_LABELS, type MuscleTag, type Subgroup } from "../lib/muscles";

type Row = MuscleSnapshot["exercises"][number];

function SubSelect({ value, onChange, optional, label }: { value: Subgroup | ""; onChange: (v: Subgroup | "") => void; optional?: boolean; label: string }) {
  return (
    <select value={value} aria-label={label} onChange={(e) => onChange(e.target.value as Subgroup | "")}>
      <option value="">{optional ? "None" : "Choose muscle"}</option>
      {GROUP_ORDER.map((g) => (
        <optgroup key={g} label={MUSCLE_GROUPS[g].label}>
          {(MUSCLE_GROUPS[g].subs as readonly Subgroup[]).map((s) => (
            <option key={s} value={s}>{SUB_LABELS[s]}</option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function ExerciseRow({ row, onChanged }: { row: Row; onChanged: () => void }) {
  const initial: MuscleTag | null = row.tag ?? row.suggestion;
  const [primary, setPrimary] = useState<Subgroup | "">(initial?.primary ?? "");
  const [secondary, setSecondary] = useState<Subgroup | "">(initial?.secondary ?? "");
  const [busy, setBusy] = useState(false);
  const confirmed = row.tag !== null;
  const changed = !confirmed || primary !== row.tag?.primary || (secondary || null) !== row.tag?.secondary;

  async function save() {
    if (!primary || !ALL_SUBS.includes(primary)) return;
    setBusy(true);
    await saveMuscleTag(row.name, { primary, secondary: secondary && secondary !== primary ? secondary : null });
    setBusy(false);
    onChanged();
  }

  return (
    <div className="tag-row">
      <div className="goal-row">
        <strong>{row.name}</strong>
        <span className="muted">{row.sessionCount} session{row.sessionCount === 1 ? "" : "s"}</span>
      </div>
      {!confirmed && row.suggestion && <div className="muted">Suggested from the name. Check it, then confirm.</div>}
      <div className="tag-row__controls">
        <label>
          <span className="muted">Primary</span>
          <SubSelect value={primary} onChange={setPrimary} label={`Primary muscle for ${row.name}`} />
        </label>
        <label>
          <span className="muted">Secondary (half credit)</span>
          <SubSelect value={secondary} onChange={setSecondary} optional label={`Secondary muscle for ${row.name}`} />
        </label>
      </div>
      <div className="tag-row__actions">
        <button type="button" className={changed ? "primary" : "btn-toggle"} disabled={busy || !primary || !changed} onClick={() => void save()}>
          {confirmed ? (changed ? "Save change" : "Saved") : "Confirm"}
        </button>
        {confirmed && (
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void clearMuscleTag(row.name).then(onChanged)}>
            Remove tag
          </button>
        )}
      </div>
    </div>
  );
}

export function TagExercisesSheet({ exercises, onClose, onChanged }: { exercises: Row[]; onClose: () => void; onChanged: () => void }) {
  const suggestible = exercises.filter((e) => !e.tag && e.suggestion);
  const [busy, setBusy] = useState(false);

  async function confirmAll() {
    setBusy(true);
    for (const e of suggestible) await saveMuscleTag(e.name, e.suggestion!);
    setBusy(false);
    onChanged();
  }

  return (
    <Sheet onClose={onClose}>
      <div className="tag-sheet">
        <h2>Tag exercises by muscle</h2>
        <p className="muted">
          Pick the main muscle each exercise trains, and optionally a second one that gets half credit. Suggestions come from the exercise name; nothing is saved until you confirm.
        </p>
        {suggestible.length > 1 && (
          <button type="button" className="btn-toggle" disabled={busy} onClick={() => void confirmAll()}>
            Confirm all {suggestible.length} suggestions
          </button>
        )}
        {exercises.length === 0 && <p className="muted">No logged lifts yet. Log a workout and its exercises will appear here.</p>}
        {exercises.map((e) => (
          <ExerciseRow key={`${e.key}:${e.tag?.primary ?? ""}:${e.tag?.secondary ?? ""}`} row={e} onChanged={onChanged} />
        ))}
        <button type="button" className="primary" onClick={onClose}>Done</button>
      </div>
    </Sheet>
  );
}
