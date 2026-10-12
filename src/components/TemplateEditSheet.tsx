import { useEffect, useState } from "react";
import {
  addTemplateExercise,
  deleteTemplateExercise,
  getTemplateExercises,
  renameTemplate,
  updateTemplateExercise,
} from "../lib/db/templates";
import type { CanonicalLift, TemplateExerciseRecord } from "../lib/db/schema";
import { CANONICAL_LIFTS, LIFT_LABELS } from "../lib/lifts";
import { SET_TYPE_OPTIONS } from "../lib/setTypes";
import { Sheet } from "./Sheet";

interface Props {
  templateId: string;
  initialName: string;
  onClose: () => void;
}

type TextField = "variation" | "notes" | "warmupSets" | "workingSets" | "reps" | "load" | "percent1RM" | "rpe" | "rest";

const PRESCRIPTION_FIELDS: { key: TextField; label: string }[] = [
  { key: "warmupSets", label: "Warm-up sets" },
  { key: "workingSets", label: "Working sets" },
  { key: "reps", label: "Reps" },
  { key: "load", label: "Load" },
  { key: "percent1RM", label: "%1RM" },
  { key: "rpe", label: "RPE" },
  { key: "rest", label: "Rest" },
];

function ExerciseEditor({ initial, onChanged, onDelete }: { initial: TemplateExerciseRecord; onChanged: () => void; onDelete: () => void }) {
  const [ex, setEx] = useState(initial);

  async function save(patch: Partial<TemplateExerciseRecord>) {
    setEx((prev) => ({ ...prev, ...patch }));
    await updateTemplateExercise(ex.id, patch);
    onChanged();
  }

  function text(key: "name" | TextField, label: string) {
    const value = ex[key] ?? "";
    return (
      <label className="calendar-view__field" key={key}>
        {label}
        <input
          value={value}
          onChange={(e) => setEx((prev) => ({ ...prev, [key]: e.target.value }))}
          onBlur={(e) => {
            const v = e.target.value.trim();
            void save({ [key]: key === "name" ? v : v || null } as Partial<TemplateExerciseRecord>);
          }}
        />
      </label>
    );
  }

  return (
    <div className="template-sheet__exercise">
      {text("name", "Exercise")}
      {text("variation", "Variation (optional)")}
      <div className="template-sheet__grid">{PRESCRIPTION_FIELDS.map((f) => text(f.key, f.label))}</div>
      {text("notes", "Notes")}
      <label className="calendar-view__field">
        Set type
        <select value={ex.setType} onChange={(e) => void save({ setType: e.target.value as TemplateExerciseRecord["setType"] })}>
          {SET_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <label className="calendar-view__field">
        Scales off
        <select
          value={ex.canonicalLift ?? ""}
          onChange={(e) => void save({ canonicalLift: (e.target.value || null) as CanonicalLift | null })}
        >
          <option value="">No lift</option>
          {CANONICAL_LIFTS.map((l) => (
            <option key={l} value={l}>
              {LIFT_LABELS[l]}
            </option>
          ))}
        </select>
      </label>
      <label className="template-sheet__check">
        <input type="checkbox" checked={ex.isOneRepMaxTest} onChange={(e) => void save({ isOneRepMaxTest: e.target.checked })} />
        1RM test exercise
      </label>
      <button type="button" className="link-button" onClick={onDelete}>
        Remove exercise
      </button>
    </div>
  );
}

/** Rename a template and edit its exercises. Changes only affect workouts started from it afterward. */
export function TemplateEditSheet({ templateId, initialName, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const [exercises, setExercises] = useState<TemplateExerciseRecord[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setExercises(await getTemplateExercises(templateId));
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [templateId]);

  async function handleAdd() {
    await addTemplateExercise(templateId);
    await load();
  }

  async function handleDelete(id: string) {
    await deleteTemplateExercise(id);
    await load();
  }

  return (
    <Sheet onClose={onClose} className="template-edit-sheet">
      <div className="progressive-overload-sheet__header">
        <h2>Edit template</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Done
        </button>
      </div>
      <label className="calendar-view__field">
        Template name
        <input value={name} onChange={(e) => setName(e.target.value)} onBlur={() => void renameTemplate(templateId, name)} />
      </label>
      <p className="muted">Edits only apply to workouts you start from this template afterward.</p>
      {loading && <p className="muted">Loading…</p>}
      {exercises.map((ex) => (
        <ExerciseEditor key={ex.id} initial={ex} onChanged={() => undefined} onDelete={() => void handleDelete(ex.id)} />
      ))}
      <button type="button" className="btn-toggle" onClick={() => void handleAdd()}>
        + Add exercise
      </button>
    </Sheet>
  );
}
