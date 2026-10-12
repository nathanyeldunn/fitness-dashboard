import { useEffect, useState } from "react";
import { deleteTemplate, getTemplates, renameTemplate, type TemplateListItem } from "../lib/db/templates";
import { TemplateEditSheet } from "./TemplateEditSheet";
import { TemplateUseSheet } from "./TemplateUseSheet";

interface Props {
  /** Opens today's (or the given date's) workout in the logger. */
  onStartWorkout: (date: string) => void;
}

export function TemplatesTab({ onStartWorkout }: Props) {
  const [templates, setTemplates] = useState<TemplateListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [using, setUsing] = useState<{ template: TemplateListItem; mode: "start" | "assign" } | null>(null);
  const [editing, setEditing] = useState<TemplateListItem | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function refresh() {
    setTemplates(await getTemplates());
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function commitRename(id: string) {
    await renameTemplate(id, renameValue);
    setRenamingId(null);
    await refresh();
  }

  async function handleDelete(id: string) {
    await deleteTemplate(id);
    setConfirmDeleteId(null);
    await refresh();
  }

  return (
    <div className="templates-tab">
      {notice && <p className="muted">{notice}</p>}
      {loading && <p className="muted">Loading…</p>}
      {!loading && templates.length === 0 && (
        <p className="muted">
          No templates yet. Open a finished workout, a plan day, or a from-scratch workout and tap “Save as template”.
        </p>
      )}

      <ul className="templates-tab__list">
        {templates.map((t) => (
          <li key={t.id} className="template-row">
            {renamingId === t.id ? (
              <div className="template-row__rename">
                <input value={renameValue} onChange={(e) => setRenameValue(e.target.value)} aria-label="Template name" />
                <button type="button" onClick={() => void commitRename(t.id)} disabled={!renameValue.trim()}>
                  Save
                </button>
                <button type="button" className="link-button" onClick={() => setRenamingId(null)}>
                  Cancel
                </button>
              </div>
            ) : (
              <div className="template-row__top">
                <span className="history-row__title">{t.name}</span>
                <span className="muted">
                  {t.exerciseCount} exercise{t.exerciseCount === 1 ? "" : "s"}
                </span>
              </div>
            )}
            <div className="template-row__actions">
              <button type="button" className="btn-toggle btn-toggle--sm" onClick={() => setUsing({ template: t, mode: "start" })}>
                Start
              </button>
              <button type="button" className="btn-toggle btn-toggle--sm" onClick={() => setUsing({ template: t, mode: "assign" })}>
                Assign to date
              </button>
              <button type="button" className="link-button" onClick={() => setEditing(t)}>
                Edit
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  setRenamingId(t.id);
                  setRenameValue(t.name);
                }}
              >
                Rename
              </button>
              {confirmDeleteId === t.id ? (
                <span className="scheduled-plan-row__confirm">
                  Delete?
                  <button type="button" className="destructive" onClick={() => void handleDelete(t.id)}>
                    Confirm
                  </button>
                  <button type="button" className="link-button" onClick={() => setConfirmDeleteId(null)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" className="link-button" onClick={() => setConfirmDeleteId(t.id)}>
                  Delete
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      {using && (
        <TemplateUseSheet
          template={using.template}
          mode={using.mode}
          onClose={() => setUsing(null)}
          onCreated={(date, started) => {
            const name = using.template.name;
            setUsing(null);
            if (started) onStartWorkout(date);
            else setNotice(`Assigned “${name}” to ${new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}.`);
          }}
        />
      )}
      {editing && (
        <TemplateEditSheet
          templateId={editing.id}
          initialName={editing.name}
          onClose={() => {
            setEditing(null);
            void refresh();
          }}
        />
      )}
    </div>
  );
}
