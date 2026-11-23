import { useState } from "react";
import type { HomeWidgetInstance, HomeWidgetSize } from "../../lib/db/schema";
import { Sheet } from "../Sheet";
import { getWidgetDefinition, getWidgetDefinitions } from "./registry";
import { WidgetTile } from "./WidgetTile";
import { newInstance, parseMulti, type WidgetCategory, type WidgetDefinition } from "./types";

const CATEGORIES: WidgetCategory[] = ["Status", "Training", "Nutrition", "Body", "Strength", "Trends", "Dev"];
const SIZE_LABEL: Record<HomeWidgetSize, string> = { small: "Small", medium: "Medium", large: "Large" };


const noop = () => {};

/** The real widget at its real size, fed by live data. Taps and drags do nothing. */
function WidgetPreview({ instance, def }: { instance: HomeWidgetInstance; def: WidgetDefinition }) {
  return (
    <div className="home-grid home-preview" style={{ ["--home-unit" as string]: "150px", ["--home-gap" as string]: "12px" }}>
      <WidgetTile
        instance={instance}
        def={def}
        index={0}
        editing={false}
        navigate={noop}
        openPlanDay={noop}
        onEnterEdit={noop}
        onEditInstance={noop}
        onRemove={noop}
        onDragOver={noop}
        onDragEnd={noop}
      />
    </div>
  );
}

const THUMB = 64;
const TILE_W: Record<HomeWidgetSize, number> = { small: 156, medium: 324, large: 324 };
const TILE_H: Record<HomeWidgetSize, number> = { small: 150, medium: 150, large: 312 };

/** Directory thumbnail: the smallest size, shrunk to fit a square. */
function WidgetThumb({ def }: { def: WidgetDefinition }) {
  const size = def.sizes.includes("small") ? "small" : def.sizes[0];
  const scale = Math.min(THUMB / TILE_W[size], THUMB / TILE_H[size]);
  const inst = { ...newInstance(def), size };
  return (
    <div className="home-dir__thumb" aria-hidden="true">
      <div
        className="home-dir__thumb-inner"
        style={{ width: TILE_W[size], height: TILE_H[size], transform: `translate(-50%, -50%) scale(${scale})` }}
      >
        <WidgetPreview instance={inst} def={def} />
      </div>
    </div>
  );
}

function OnHomeBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return <span className="home-dir__badge">{count === 1 ? "On Home" : `On Home \u00d7${count}`}</span>;
}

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
              className={instance.size === s ? "home-chip home-chip--on" : "home-chip"}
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
  /** Widgets already on Home. Shown as a note only; adding another is never blocked. */
  placed: HomeWidgetInstance[];
  onAdd: (instance: HomeWidgetInstance) => void;
  onClose: () => void;
}

/** Widget directory: search and browse by category, open one to pick size and options, then add it. */
export function AddWidgetSheet({ placed, onAdd, onClose }: AddProps) {
  const defs = getWidgetDefinitions();
  const [draft, setDraft] = useState<HomeWidgetInstance | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<WidgetCategory | "All">("All");
  const draftDef = draft ? getWidgetDefinition(draft.type) : undefined;
  const countOf = (id: string) => placed.filter((w) => w.type === id).length;

  const q = query.trim().toLowerCase();
  const visible = defs.filter(
    (d) => (category === "All" || d.category === category) && (!q || d.title.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)),
  );
  const present = CATEGORIES.filter((c) => defs.some((d) => d.category === c));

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
          {countOf(draftDef.id) > 0 && (
            <p className="home-dir__note">
              Already on Home{countOf(draftDef.id) > 1 ? ` (${countOf(draftDef.id)})` : ""}. You can still add another.
            </p>
          )}
          <WidgetPreview key={`${draft.size}-${draft.paged}`} instance={draft} def={draftDef} />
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
        <>
          <input
            type="search"
            className="home-dir__search"
            placeholder="Search widgets"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="home-dir__chips">
            {(["All", ...present] as const).map((c) => (
              <button key={c} type="button" className={category === c ? "home-chip home-chip--on" : "home-chip"} onClick={() => setCategory(c)}>
                {c}
              </button>
            ))}
          </div>
          {visible.length === 0 && <p className="muted">No widgets match.</p>}
          {present.map((c) => {
            const group = visible.filter((d) => d.category === c);
            if (group.length === 0) return null;
            return (
              <section key={c}>
                <h4 className="home-dir__group">{c}</h4>
                <ul className="home-gallery">
                  {group.map((d) => (
                    <li key={d.id}>
                      <button type="button" className="home-dir__row" onClick={() => setDraft(newInstance(d))}>
                        <WidgetThumb def={d} />
                        <span className="home-dir__text">
                          <strong>
                            {d.title} <OnHomeBadge count={countOf(d.id)} />
                          </strong>
                          <span>{d.description}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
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
      {def && <WidgetPreview key={`${instance.size}-${instance.paged}`} instance={instance} def={def} />}
      {def && <WidgetConfigForm def={def} instance={instance} onChange={onChange} />}
      <button type="button" className="home-config__remove" onClick={onRemove}>
        Remove widget
      </button>
    </Sheet>
  );
}
