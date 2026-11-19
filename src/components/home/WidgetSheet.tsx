import { useState } from "react";
import type { HomeWidgetInstance, HomeWidgetSize } from "../../lib/db/schema";
import { Sheet } from "../Sheet";
import { getWidgetDefinition, getWidgetDefinitions } from "./registry";
import { newInstance, parseMulti, type WidgetDefinition } from "./types";

const SIZE_LABEL: Record<HomeWidgetSize, string> = { small: "Small", medium: "Medium", large: "Large" };

interface FormProps {
  def: WidgetDefinition;
  instance: HomeWidgetInstance;
  onChange: (next: HomeWidgetInstance) => void;
}

/** Size picker, per-instance settings and the paged toggle + page choice. Shared by "add" and "edit". */
function WidgetConfigForm({ def, instance, onChange }: FormProps) {
  const pages = def.pages ?? [];
  return (
    <div className="home-config">
      <div className="home-config__group">
        <h4>Size</h4>
        <div className="home-config__chips">
          {def.sizes.map((s) => (
            <button
              key={s}
              type="button"
              className={instance.size === s ? "chip chip--on" : "chip"}
              onClick={() => onChange({ ...instance, size: s })}
            >
              {SIZE_LABEL[s]}
            </button>
          ))}
        </div>
      </div>

      {(def.settings ?? []).map((f) =>
        f.multi ? (
          <div key={f.key} className="home-config__group">
            <h4>{f.label}</h4>
            <div className="home-config__pages">
              {f.options.map((o) => {
                const chosen = parseMulti(instance.settings[f.key], f.default);
                return (
                  <label key={o.value} className="home-config__toggle">
                    <input
                      type="checkbox"
                      checked={chosen.includes(o.value)}
                      onChange={(e) => {
                        const next = f.options.map((x) => x.value).filter((v) => (v === o.value ? e.target.checked : chosen.includes(v)));
                        if (next.length === 0) return;
                        onChange({ ...instance, settings: { ...instance.settings, [f.key]: next.join(",") } });
                      }}
                    />
                    {o.label}
                  </label>
                );
              })}
            </div>
          </div>
        ) : (
          <label key={f.key} className="home-config__group">
            <h4>{f.label}</h4>
            <select
              value={String(instance.settings[f.key] ?? f.default)}
              onChange={(e) => onChange({ ...instance, settings: { ...instance.settings, [f.key]: e.target.value } })}
            >
              {f.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
        ),
      )}

      {pages.length > 1 && (def.pagedSizes ?? [instance.size]).includes(instance.size) && (
        <div className="home-config__group">
          <label className="home-config__toggle">
            <input
              type="checkbox"
              checked={instance.paged}
              onChange={(e) => onChange({ ...instance, paged: e.target.checked })}
            />
            Paged (swipe through pages)
          </label>
          {instance.paged && (
            <div className="home-config__pages">
              {pages.map((p) => (
                <label key={p.id} className="home-config__toggle">
                  <input
                    type="checkbox"
                    checked={instance.pages.includes(p.id)}
                    onChange={(e) => {
                      const on = e.target.checked;
                      // Keep def order regardless of tick order.
                      const next = pages.map((x) => x.id).filter((id) => (id === p.id ? on : instance.pages.includes(id)));
                      onChange({ ...instance, pages: next });
                    }}
                  />
                  {p.label}
                </label>
              ))}
              {instance.pages.length < 2 && <p className="muted">Pick at least two pages to swipe between.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface AddProps {
  onAdd: (instance: HomeWidgetInstance) => void;
  onClose: () => void;
}

/** Widget gallery: pick a type, configure it, add it. */
export function AddWidgetSheet({ onAdd, onClose }: AddProps) {
  const defs = getWidgetDefinitions();
  const [draft, setDraft] = useState<HomeWidgetInstance | null>(null);
  const draftDef = draft ? getWidgetDefinition(draft.type) : undefined;

  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>{draftDef ? draftDef.title : "Add widget"}</h2>
        <button type="button" className="link-button" onClick={draftDef ? () => setDraft(null) : onClose}>
          {draftDef ? "Back" : "Close"}
        </button>
      </div>
      {draft && draftDef ? (
        <>
          <p className="muted">{draftDef.description}</p>
          <WidgetConfigForm def={draftDef} instance={draft} onChange={setDraft} />
          <button
            type="button"
            className="primary"
            disabled={draft.paged && draft.pages.length < 2}
            onClick={() => onAdd(draft)}
          >
            Add to Home
          </button>
        </>
      ) : defs.length === 0 ? (
        <p className="muted">No widgets available yet.</p>
      ) : (
        <ul className="home-gallery">
          {defs.map((d) => (
            <li key={d.id}>
              <button type="button" className="home-gallery__item" onClick={() => setDraft(newInstance(d))}>
                <strong>{d.title}</strong>
                <span>{d.description}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

interface EditProps {
  instance: HomeWidgetInstance;
  onChange: (next: HomeWidgetInstance) => void;
  onRemove: () => void;
  onClose: () => void;
}

export function EditWidgetSheet({ instance, onChange, onRemove, onClose }: EditProps) {
  const def = getWidgetDefinition(instance.type);
  return (
    <Sheet onClose={onClose}>
      <div className="progressive-overload-sheet__header">
        <h2>{def?.title ?? "Widget"}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Done
        </button>
      </div>
      {def && <WidgetConfigForm def={def} instance={instance} onChange={onChange} />}
      <button type="button" className="home-config__remove" onClick={onRemove}>
        Remove widget
      </button>
    </Sheet>
  );
}
