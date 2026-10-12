import { useEffect, useState } from "react";
import { saveTemplate, sourceHasOneRepMaxTest, type SaveTemplateSource } from "../lib/db/templates";
import { Sheet } from "./Sheet";

interface Props {
  source: SaveTemplateSource;
  defaultName: string;
  onClose: () => void;
}

/** Saves a plan day or from-scratch workout as a structure-only template (no logged weights, independent of its source). */
export function SaveTemplateSheet({ source, defaultName, onClose }: Props) {
  const [name, setName] = useState(defaultName);
  const [hasOneRM, setHasOneRM] = useState(false);
  const [keepOneRM, setKeepOneRM] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void sourceHasOneRepMaxTest(source).then((v) => !cancelled && setHasOneRM(v));
    return () => {
      cancelled = true;
    };
  }, [source]);

  async function handleSave() {
    if (!name.trim() || saving) return;
    setSaving(true);
    await saveTemplate(source, name, keepOneRM);
    setSaved(true);
    setSaving(false);
  }

  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>Save as template</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>
      {saved ? (
        <>
          <p>Saved “{name.trim()}”. Find it under Workouts → Templates.</p>
          <button type="button" className="primary" onClick={onClose}>
            Done
          </button>
        </>
      ) : (
        <div className="recipe-form">
          <label className="calendar-view__field">
            Template name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <p className="muted">Saves the exercises and targets only — not the weights you logged.</p>
          {hasOneRM && (
            <label className="template-sheet__check">
              <input type="checkbox" checked={keepOneRM} onChange={(e) => setKeepOneRM(e.target.checked)} />
              Keep 1RM test flag on exercises that have it
            </label>
          )}
          <button type="button" className="primary" onClick={() => void handleSave()} disabled={!name.trim() || saving}>
            Save template
          </button>
        </div>
      )}
    </Sheet>
  );
}
