import { useEffect, useRef, useState } from "react";
import { getPageLayout, savePageLayout } from "../../lib/db/homeLayout";
import type { HomeWidgetInstance } from "../../lib/db/schema";
import { IconPlus } from "../icons";
import { PageHeader } from "../PageHeader";
import { getWidgetDefinition } from "./registry";
import { startingWidgets, type HomePageId } from "./pages";
import type { HomeRoute } from "./types";
import { AddWidgetSheet, EditWidgetSheet } from "./WidgetSheet";
import { WidgetTile } from "./WidgetTile";

const SWAP_COOLDOWN_MS = 200;

interface Props {
  page: HomePageId;
  title: string;
  navigate: (route: HomeRoute) => void;
  openPlanDay: (dayId: string) => void;
  onOpenMenu: () => void;
  /** Bumped when something that can change data closes, so widgets refetch. */
  dataVersion: number;
  /** Reports edit mode so the pager can stop swiping while tiles are being dragged. */
  onEditingChange: (editing: boolean) => void;
}

/** One swipeable page: its own widget layout with add, remove, resize and drag-to-reorder. */
export function WidgetPage({ page, title, navigate, openPlanDay, onOpenMenu, dataVersion, onEditingChange }: Props) {
  const [widgets, setWidgets] = useState<HomeWidgetInstance[] | null>(null);
  const [editing, setEditingState] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const lastSwap = useRef(0);
  /** Tile just swapped with; ignored until the pointer reaches a different tile (prevents A<->B flip-flop). */
  const lastTarget = useRef<string | null>(null);

  function setEditing(v: boolean) {
    setEditingState(v);
    onEditingChange(v);
  }

  useEffect(() => {
    let cancelled = false;
    void getPageLayout(page).then((saved) => {
      if (cancelled) return;
      if (saved) setWidgets(saved);
      else {
        const seeded = startingWidgets(page);
        setWidgets(seeded);
        void savePageLayout(page, seeded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [page]);

  if (widgets === null) return null;

  function update(next: HomeWidgetInstance[]) {
    setWidgets(next);
    void savePageLayout(page, next);
  }

  function handleDragOver(id: string, x: number, y: number) {
    if (!widgets || Date.now() - lastSwap.current < SWAP_COOLDOWN_MS) return;
    const targetId = document
      .elementsFromPoint(x, y)
      .map((el) => (el as HTMLElement).closest<HTMLElement>("[data-widget-id]")?.dataset.widgetId)
      .find((wid) => wid && wid !== id);
    if (!targetId) {
      lastTarget.current = null;
      return;
    }
    if (targetId === lastTarget.current) return;
    const from = widgets.findIndex((w) => w.id === id);
    const to = widgets.findIndex((w) => w.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...widgets];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    lastSwap.current = Date.now();
    lastTarget.current = targetId;
    update(next);
  }

  const editingInstance = widgets.find((w) => w.id === editingId) ?? null;

  return (
    <div className={editing ? "home-page home-view--editing" : "home-page"}>
      <PageHeader title={title} onOpenSettings={onOpenMenu} />
      <div className="home-toolbar">
        {editing && (
          <button type="button" className="home-pill" onClick={() => setAdding(true)}>
            + Add widget
          </button>
        )}
        <button type="button" className="home-pill home-toolbar__edit" onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Edit"}
        </button>
      </div>

      {widgets.length === 0 ? (
        <div className="home-empty">
          <p>This page is empty.</p>
          <p className="muted">Add widgets for the at-a-glance numbers you care about.</p>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setEditing(true);
              setAdding(true);
            }}
          >
            Add widget
          </button>
        </div>
      ) : (
        <div className="home-grid">
          {widgets.map((w, i) => (
            <WidgetTile
              key={`${w.id}:${dataVersion}`}
              instance={w}
              def={getWidgetDefinition(w.type)}
              index={i}
              editing={editing}
              navigate={navigate}
              openPlanDay={openPlanDay}
              onEnterEdit={() => setEditing(true)}
              onEditInstance={() => setEditingId(w.id)}
              onRemove={() => update(widgets.filter((x) => x.id !== w.id))}
              onDragOver={handleDragOver}
              onDragEnd={() => {
                lastTarget.current = null;
              }}
            />
          ))}
          {editing && (
            <button type="button" className="home-tile home-tile--small home-add-tile" onClick={() => setAdding(true)}>
              <IconPlus width={28} height={28} />
              <span>Add widget</span>
            </button>
          )}
        </div>
      )}

      {adding && (
        <AddWidgetSheet
          placed={widgets}
          onClose={() => setAdding(false)}
          onAdd={(inst) => {
            update([...widgets, inst]);
            setAdding(false);
          }}
        />
      )}
      {editingInstance && (
        <EditWidgetSheet
          instance={editingInstance}
          onChange={(next) => update(widgets.map((w) => (w.id === next.id ? next : w)))}
          onRemove={() => {
            update(widgets.filter((w) => w.id !== editingInstance.id));
            setEditingId(null);
          }}
          onClose={() => setEditingId(null)}
        />
      )}
    </div>
  );
}
